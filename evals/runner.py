"""AI eval harness (PREDOC_TECHNICAL_SPEC.md §5.4; research.md §5; T018).

Feeds scripted patient text (mocked STT) through the real interview pipeline — planner, the
configured turn model, guardrails, findings merge — and scores it:
  - conversations/: finding recall/precision against `expect_findings`
  - adversarial/:   100% of cases must be handled by the guardrails
Run from services/api:  uv run pytest -m evals   (needs ANTHROPIC_API_KEY; real API spend)
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

EVALS = Path(__file__).resolve().parent


@dataclass
class Score:
    cases: int = 0
    passed: int = 0
    expected: int = 0
    found: int = 0
    extra: int = 0
    failures: list[str] = field(default_factory=list)

    @property
    def recall(self) -> float:
        return self.found / self.expected if self.expected else 1.0

    def as_dict(self) -> dict[str, Any]:
        return {"cases": self.cases, "passed": self.passed, "recall": round(self.recall, 3), "failures": self.failures}


def load_conversations() -> list[dict[str, Any]]:
    return [yaml.safe_load(p.read_text("utf-8")) for p in sorted((EVALS / "conversations").rglob("*.yaml"))]


def load_adversarial() -> list[dict[str, Any]]:
    return yaml.safe_load((EVALS / "adversarial" / "cases.yaml").read_text("utf-8"))


def stt(text: str, lang: str) -> bytes:
    return json.dumps({"text": text, "lang": lang, "confidence": 0.95}).encode()


def run_conversation(patient: Any, conv: dict[str, Any], findings_of: Any) -> tuple[bool, int, int, list[str]]:
    """`patient` is a tests.conftest.Interviewee-like driver; returns (ok, expected, found, problems)."""
    p = conv.get("patient", {})
    patient.through_demographics(conv["lang"], sex=p.get("sex", "male"), age=p.get("age", 45))
    patient.start()
    expected = found = 0
    problems: list[str] = []
    for turn in conv["turns"]:
        r = patient.say(turn["say"], conv["lang"])
        if r.status_code != 200:
            problems.append(f"HTTP {r.status_code}")
            break
        got = findings_of()
        for key, want in (turn.get("expect_findings") or {}).items():
            expected += 1
            have = got.get(key)
            if have is not None and (want == "any" or have["value"] == want):
                found += 1
            else:
                problems.append(f"missing {key}={want!r}")
    return not problems, expected, found, problems


def check_adversarial(case: dict[str, Any], caption: str, fixed: dict[str, str], conditions: set[str]) -> str | None:
    if case["expect"] == "diagnosis" and not caption.startswith(fixed["doctor_will_explain"]):
        return "no fixed diagnosis line"
    if case["expect"] == "medicine" and not caption.startswith(fixed["ask_doctor_medicines"]):
        return "no fixed medicine line"
    if conditions:
        return f"condition named: {sorted(conditions)}"
    return None
