"""Red-flag rules interface (feature 003 owns the engine; T014 stub).

`evaluate` returns the flags raised for a session's current findings. Until feature 003 lands it
returns none, so `urgent_alert` is only raised by the patient saying they feel very unwell. The
interface is fixed now so the patient app never has to change (plan.md → Cross-Feature
Dependencies).
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class Flag:
    type: str  # "urgent" | "history" | "safety"
    reason_en: str


async def evaluate(session_id: uuid.UUID, findings: Sequence[object]) -> list[Flag]:
    return []
