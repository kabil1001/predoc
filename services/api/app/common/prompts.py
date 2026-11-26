"""Fixed patient prompts per language (seed/prompts/{lang}.json)."""

import json
from functools import lru_cache
from pathlib import Path

from app.config import get_settings


@lru_cache
def load_prompts(lang: str) -> dict[str, str]:
    path: Path = get_settings().seed_dir / "prompts" / f"{lang}.json"
    return json.loads(path.read_text(encoding="utf-8"))["strings"]


@lru_cache
def consent_text_version(lang: str) -> str:
    path: Path = get_settings().seed_dir / "prompts" / f"{lang}.json"
    return json.loads(path.read_text(encoding="utf-8"))["_meta"]["consent_text_version"]
