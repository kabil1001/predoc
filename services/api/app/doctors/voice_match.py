"""Spoken doctor name → top-3 eligible doctors (research.md §3, PREDOC_TECHNICAL_SPEC.md §6.4).

Pipeline: transliterate native script to Latin → drop honorifics ("doctor", "sahab", "madam",
"ji", "wale"…) → normalise spelling (aa/a, w/v, aspirates, doubled letters, schwa) → fuzzy-match
each spoken word against each doctor's first/last name with rapidfuzz. A spoken room number
that matches a doctor's room is an exact hit. Deterministic and cheap: no LLM.
"""

import re
import unicodedata
import uuid
from dataclasses import dataclass

from indic_transliteration import sanscript
from rapidfuzz import fuzz

_SCRIPTS = [  # (first codepoint, last codepoint, sanscript scheme)
    (0x0900, 0x097F, sanscript.DEVANAGARI), (0x0980, 0x09FF, sanscript.BENGALI),
    (0x0A00, 0x0A7F, sanscript.GURMUKHI), (0x0A80, 0x0AFF, sanscript.GUJARATI),
    (0x0B00, 0x0B7F, sanscript.ORIYA), (0x0B80, 0x0BFF, sanscript.TAMIL),
    (0x0C00, 0x0C7F, sanscript.TELUGU), (0x0C80, 0x0CFF, sanscript.KANNADA),
    (0x0D00, 0x0D7F, sanscript.MALAYALAM),
]

# Honorifics and filler, compared *after* normalisation, so spelling variants collapse.
_STOPWORDS_RAW = (
    "doctor dr doc daktar dakter daktor dactor doktar doktor dokter dagdar daktaru taktar tak "
    "sahab saheb sahib saab sab madam maadam mam medam ji jee wale wala wali vale vala vali "
    "room ke ka ki ko se the ne miss mister mr mrs sir garu avaru"
)

MATCH_THRESHOLD = 70.0
NUMBER_WORDS = {
    "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
    "nine": "9", "ten": "10", "eleven": "11", "twelve": "12", "thirteen": "13", "fourteen": "14", "fifteen": "15",
    "sixteen": "16", "seventeen": "17", "eighteen": "18", "nineteen": "19", "twenty": "20",
}


def _script_of(ch: str) -> str | None:
    cp = ord(ch)
    for lo, hi, scheme in _SCRIPTS:
        if lo <= cp <= hi:
            return scheme
    return None


def to_latin(text: str) -> str:
    """Transliterate each native-script run to Latin (ITRANS), leaving Latin text as is."""
    out: list[str] = []
    run: list[str] = []
    run_scheme: str | None = None

    def flush() -> None:
        if run:
            out.append(sanscript.transliterate("".join(run), run_scheme, sanscript.ITRANS))
            run.clear()

    for ch in unicodedata.normalize("NFC", text):
        scheme = _script_of(ch)
        if scheme and (scheme == run_scheme or not run):
            run_scheme = scheme
            run.append(ch)
        elif scheme:
            flush()
            run_scheme = scheme
            run.append(ch)
        else:
            flush()
            run_scheme = None
            out.append(ch)
    flush()
    return "".join(out)


def normalise_word(word: str) -> str:
    w = word.lower()
    w = re.sub(r"[^a-z0-9]", "", w)
    if not w or w.isdigit():
        return w
    for a, b in (("ph", "f"), ("bh", "b"), ("dh", "d"), ("th", "t"), ("kh", "k"), ("gh", "g"), ("ch", "c"),
                 ("sh", "s"), ("ck", "k"), ("q", "k"), ("z", "j"), ("w", "v"), ("ee", "i"), ("oo", "u"),
                 ("aa", "a"), ("ii", "i"), ("uu", "u"), ("y", "i")):
        w = w.replace(a, b)
    w = w[0] + w[1:].replace("h", "")  # aspirates and silent h: mehta/mehata/metha → meta
    # Tamil script has no voiced/unvoiced contrast (த transliterates as "dh"), so ignore voicing
    # on both sides: d/t, g/k, b/p.
    w = w.translate(str.maketrans("dgb", "tkp"))
    w = re.sub(r"(.)\1+", r"\1", w)  # doubled letters: mettA → meta
    if len(w) > 3 and w.endswith("a") and w[-2] not in "aeiou" and w[-3] not in "aeiou":
        w = w[:-1]  # trailing schwa from Indic transliteration after a cluster: mehata stays, "raava"→ below
    w = re.sub(r"av$", "ao", w)  # राव → rava/rav ↔ Rao
    w = re.sub(r"ava$", "ao", w)
    return w


_STOPWORDS = {normalise_word(w) for w in _STOPWORDS_RAW.split()}


def query_tokens(text: str) -> list[str]:
    latin = to_latin(text)
    tokens = [normalise_word(t) for t in re.split(r"[\s,.\-!?।]+", latin)]
    tokens = [NUMBER_WORDS.get(t, t) for t in tokens if t]
    keep = []
    for t in tokens:
        if t.isdigit():
            keep.append(t)
        elif t not in _STOPWORDS and not any(fuzz.ratio(t, s) >= 90 for s in _STOPWORDS if len(s) >= 5):
            keep.append(t)
    return keep


@dataclass
class Candidate:
    doctor_id: uuid.UUID
    full_name: str
    room_no: str | None


def name_tokens(full_name: str) -> list[str]:
    return [t for t in (normalise_word(w) for w in full_name.split()) if t and t not in _STOPWORDS]


def score(tokens: list[str], cand: Candidate) -> float:
    if not tokens:
        return 0.0
    if cand.room_no and any(t == cand.room_no for t in tokens if t.isdigit()):
        return 100.0
    words = [t for t in tokens if not t.isdigit()]
    if not words:
        return 0.0
    names = name_tokens(cand.full_name)
    per_word = [max(fuzz.ratio(w, n) for n in names) for w in words]
    # A doctor matches on any one name part (patients say "Rao madam" or "Anita doctor");
    # extra spoken words that match too raise the score.
    best = max(per_word)
    bonus = sum(s for s in per_word if s >= MATCH_THRESHOLD) - best
    return min(100.0, best + 0.1 * bonus)


def rank(text: str, candidates: list[Candidate], limit: int = 3) -> list[tuple[Candidate, float]]:
    tokens = query_tokens(text)
    scored = [(c, round(score(tokens, c), 1)) for c in candidates]
    hits = [(c, s) for c, s in scored if s >= MATCH_THRESHOLD]
    return sorted(hits, key=lambda cs: (-cs[1], cs[0].full_name))[:limit]
