"""The per-turn model call (PREDOC_TECHNICAL_SPEC.md §5.2) behind a small interface, so the
pipeline can run on Claude (production) or on the deterministic offline model (local dev and
tests without an API key)."""

import json
from dataclasses import dataclass, field
from typing import Any, Protocol

from app.ai.schemas import TurnResult


@dataclass(frozen=True)
class AllowedQuestion:
    id: str
    fact_key: str
    answer_type: str
    text_en: str
    text_lang: str


@dataclass
class TurnRequest:
    lang: str
    lang_name: str
    speaker_role: str | None
    caregiver_relation: str | None
    patient_age: float | None
    patient_sex: str | None
    question_set_block: str  # stable per question set: cached
    allowed: list[AllowedQuestion]
    pending: AllowedQuestion | None
    findings: list[dict[str, Any]]
    history: list[tuple[str, str]]  # (speaker, English text), last 6 turns
    utterance: str

    def user_message(self) -> str:
        """Everything that changes per turn, after the cached prefix (§4.4: last 6 turns only)."""
        ctx = {
            "session_language": f"{self.lang} ({self.lang_name})",
            "answering": "caregiver" + (f" ({self.caregiver_relation})" if self.caregiver_relation else "")
            if self.speaker_role == "caregiver" else "patient",
            "patient": {"age": self.patient_age, "sex": self.patient_sex},
            "pending_question": None if self.pending is None else
            {"id": self.pending.id, "fact_key": self.pending.fact_key, "asked": self.pending.text_en},
            "allowed_questions": [
                {"id": q.id, "fact_key": q.fact_key, "answer_type": q.answer_type, "english": q.text_en,
                 "doctor_wording_in_session_language": q.text_lang}
                for q in self.allowed
            ],
            "findings_so_far": self.findings,
            "recent_turns": [{"speaker": s, "text_en": t} for s, t in self.history],
        }
        return (
            "<context>\n" + json.dumps(ctx, ensure_ascii=False, sort_keys=True) + "\n</context>\n"
            "<patient_answer>\n" + self.utterance + "\n</patient_answer>"
        )


@dataclass
class TurnOutcome:
    result: TurnResult | None
    refused: bool = False
    model: str = ""
    usage: dict[str, int] = field(default_factory=dict)


@dataclass
class RecapRequest:
    lang: str
    lang_name: str
    speaker_role: str | None
    facts_en: list[str]


class ModelUnavailable(Exception):
    """The model timed out or failed after retries; the client should resend the same clip."""


class TurnModel(Protocol):
    name: str

    async def turn(self, req: TurnRequest) -> TurnOutcome: ...

    async def recap(self, req: RecapRequest) -> str | None: ...


def question_set_block(questions: list[tuple[str, str, str]]) -> str:
    """The doctor's published questions (id, fact_key, English wording), byte-stable for caching."""
    lines = [f"- {qid} [{fact}] {text}" for qid, fact, text in sorted(questions)]
    return "# This doctor's published questions (you may only ask these)\n" + "\n".join(lines)
