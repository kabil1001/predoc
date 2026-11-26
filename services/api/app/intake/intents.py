"""Control phrases checked before any model call (T032; FR-009): "repeat" and "I don't know" work
in every supported language even when the model is slow or unavailable."""

import re
from functools import lru_cache
from pathlib import Path

import yaml

from app.config import get_settings


@lru_cache
def _phrases() -> dict[str, dict[str, list[str]]]:
    path: Path = get_settings().seed_dir / "guardrails" / "control-phrases.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _norm(text: str) -> str:
    return " ".join(re.sub(r"[.,!?।॥'\"]", " ", text.lower().replace("’", "'")).split())


def control_intent(text: str, lang: str) -> str | None:
    """'repeat', 'dont_know' or None — whole-utterance match in the session language or English."""
    t = _norm(text)
    if not t:
        return None
    for intent in ("repeat", "dont_know"):
        table = _phrases()[intent]
        candidates = {_norm(p) for p in table.get(lang, []) + table.get("en", [])}
        if t in candidates:
            return intent
    return None
