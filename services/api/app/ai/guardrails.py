"""Guardrails on everything the model produces (PREDOC_TECHNICAL_SPEC.md §5.3; Articles I, VI, IX).

1. Question whitelist: the next question must be one the planner allows; otherwise the planner's
   default question and its pre-translated wording are used.
2. Diagnosis / medicine questions get fixed, pre-translated lines, never model text.
3. Condition-name filter on model-written patient-facing text (terms the doctor's own question
   uses, or the patient said themselves, are allowed).
4. Script check: a reply for a non-English session must be in that language's script.
5. Fidelity check: numbers, durations and drug names must survive the English translation.
"""

import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import yaml

from app.ai.numbers import drugs_in, numbers_in, units_in
from app.config import get_settings

SCRIPT_RANGES = {
    "hi": (0x0900, 0x097F), "mr": (0x0900, 0x097F), "bn": (0x0980, 0x09FF), "pa": (0x0A00, 0x0A7F),
    "gu": (0x0A80, 0x0AFF), "od": (0x0B00, 0x0B7F), "ta": (0x0B80, 0x0BFF), "te": (0x0C00, 0x0C7F),
    "kn": (0x0C80, 0x0CFF), "ml": (0x0D00, 0x0D7F),
}


@lru_cache
def condition_terms() -> dict[str, list[str]]:
    path: Path = get_settings().seed_dir / "guardrails" / "condition-terms.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def find_condition_terms(text: str, lang: str) -> set[str]:
    terms = set(condition_terms().get(lang, [])) | set(condition_terms().get("en", []))
    low = text.lower()
    hits = set()
    for term in terms:
        t = term.lower()
        if t.isascii():
            if re.search(rf"(?<![a-z]){re.escape(t)}(?![a-z])", low):
                hits.add(t)
        elif t in low:
            hits.add(t)
    return hits


def in_session_script(text: str, lang: str) -> bool:
    if lang not in SCRIPT_RANGES:
        return True
    lo, hi = SCRIPT_RANGES[lang]
    return any(lo <= ord(ch) <= hi for ch in text)


def reply_is_safe(reply: str, lang: str, allowed_terms_text: str) -> bool:
    """Model-written reply passes the condition filter and the script check."""
    if not reply.strip() or not in_session_script(reply, lang):
        return False
    allowed = find_condition_terms(allowed_terms_text, lang)
    return not (find_condition_terms(reply, lang) - allowed)


@dataclass(frozen=True)
class FidelityResult:
    ok: bool
    reasons: tuple[str, ...] = ()


def check_fidelity(original: str, english: str, lang: str = "hi") -> FidelityResult:
    """Research.md §3: the translation must keep every number, duration unit and drug name, and
    must not add any. Mismatch → the turn is flagged low_fidelity (shown to the doctor)."""
    reasons = []
    # English-language sessions read English number words only ("do you…" is not Hindi "do" = 2).
    if numbers_in(original, english=lang == "en") != numbers_in(english, english=True):
        reasons.append("numbers")
    if units_in(original) != units_in(english):
        reasons.append("duration_units")
    if drugs_in(original) != drugs_in(english):
        reasons.append("drug_names")
    return FidelityResult(ok=not reasons, reasons=tuple(reasons))
