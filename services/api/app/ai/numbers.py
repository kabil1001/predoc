"""Numbers, durations and drug names in patient speech: shared by the fidelity check
(research.md §3) and the offline turn model."""

import re
from functools import lru_cache
from pathlib import Path

import yaml

from app.config import get_settings
from app.doctors.voice_match import to_latin
from app.intake.parsing import _EN_TENS, _EN_UNITS, _FRACTIONS, _HI_NUM, _INDIC_DIGITS, _words

UNIT_WORDS: dict[str, str] = {}
for unit, words in {
    "hour": "hour hours hr hrs ghanta ghante ghanton घंटा घंटे घंटों",
    "day": "day days din dino dinon दिन दिनों দিন రోజు రోజులు நாள் நாட்கள் દિવસ ದಿನ ದಿನಗಳು ദിവസം ਦਿਨ ଦିନ दिवस",
    "week": "week weeks hafta hafte hafton हफ़्ता हफ़्ते हफ्ता हफ्ते सप्ताह সপ্তাহ వారం వారాలు வாரம் வாரங்கள் અઠવાડિયા ವಾರ ആഴ്ച ਹਫ਼ਤੇ ସପ୍ତାହ आठवडे",
    "month": "month months mahina mahine महीना महीने মাস నెల నెలలు மாதம் மாதங்கள் મહિના ತಿಂಗಳು മാസം ਮਹੀਨੇ ମାସ महिने",
    "year": "year years saal sal varsh साल वर्ष বছর సంవత్సరం ஆண்டு வருடம் વર્ષ ವರ್ಷ വർഷം ਸਾਲ ବର୍ଷ",
}.items():
    for w in words.split():
        UNIT_WORDS[w] = unit
RELATIVE = {"yesterday": ("day", 1.0), "kal": ("day", 1.0), "कल": ("day", 1.0), "today": ("day", 0.0),
            "aaj": ("day", 0.0), "आज": ("day", 0.0)}


def numbers_in(text: str, english: bool = False) -> set[float]:
    """Every number in the text: digits in any Indian script, English and Hindi number words."""
    t = text.translate(_INDIC_DIGITS)
    out = {float(d) for d in re.findall(r"\d+(?:\.\d+)?", t)}
    words = _words(t.replace("-", " "))
    for i, w in enumerate(words):
        nxt = words[i + 1] if i + 1 < len(words) else ""
        if w in _EN_TENS:
            unit = _EN_UNITS.get(nxt, 0)
            out.add(float(_EN_TENS[w] + (unit if unit < 10 else 0)))
        elif w in _EN_UNITS and not (i and words[i - 1] in _EN_TENS):
            # "one" is usually a pronoun in English ("the one on the left"): count it only before a unit.
            if w == "one" and english and nxt not in UNIT_WORDS:
                continue
            out.add(float(_EN_UNITS[w]))
        elif not english and w in _HI_NUM:
            out.add(float(_HI_NUM[w]))
        elif w in _FRACTIONS:
            out.add(_FRACTIONS[w])
    return out


def units_in(text: str) -> set[str]:
    return {UNIT_WORDS[w] for w in _words(text) if w in UNIT_WORDS}


def duration_in(text: str) -> tuple[float, str] | None:
    """First "<number> <unit>" in the text, e.g. ("3", "day"); relative words like "kal se" → 1 day."""
    t = text.translate(_INDIC_DIGITS)
    words = _words(t)
    nums = numbers_in(t)
    for i, w in enumerate(words):
        if w in UNIT_WORDS:
            prev = words[i - 1] if i else ""
            n = next(iter(numbers_in(prev) or ([min(nums)] if nums else [1.0])))
            return n, UNIT_WORDS[w]
    for w in words:
        if w in RELATIVE:
            unit, n = RELATIVE[w]
            return n, unit
    return None


@lru_cache
def drug_names() -> frozenset[str]:
    path: Path = get_settings().seed_dir / "guardrails" / "drug-names.yaml"
    return frozenset(yaml.safe_load(path.read_text(encoding="utf-8")))


def drugs_in(text: str) -> set[str]:
    latin = to_latin(text).lower()
    words = set(re.findall(r"[a-z]+", latin))
    return {d for d in drug_names() if d in words}
