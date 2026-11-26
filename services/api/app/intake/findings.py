"""Merge the model's FindingUpdates into Finding rows (T048; research.md §6; FR-003, FR-015).

- A `negative` is only recorded for the question that was actually asked (an explicit "no"),
  never inferred from silence or volunteered speech.
- `unclear` is only recorded for the pending question.
- Same fact, same value: the new turn is appended to `source_turn_ids` (re-confirmed).
- Same fact, different value: a new row is written and the old one gets `superseded_by`;
  nothing is overwritten (the doctor can see what was corrected).
"""

import uuid
from dataclasses import dataclass, field
from datetime import datetime

from app.ai.schemas import FindingUpdate
from app.intake.models import Finding


@dataclass
class MergeResult:
    created: list[Finding] = field(default_factory=list)
    reconfirmed: list[Finding] = field(default_factory=list)
    superseded: list[Finding] = field(default_factory=list)
    answered_pending: bool = False
    unclear_pending: bool = False


def merge_findings(
    active: list[Finding],
    updates: list[FindingUpdate],
    *,
    session_id: uuid.UUID,
    turn_id: uuid.UUID,
    pending_fact: str | None,
    delete_after: datetime,
) -> MergeResult:
    out = MergeResult()
    by_fact = {f.fact_key: f for f in active if f.superseded_by is None}
    for u in updates:
        is_pending = pending_fact is not None and u.fact_key == pending_fact
        if u.kind == "negative" and not is_pending:
            continue
        if u.status == "unclear":
            if is_pending and not any(x.fact_key == pending_fact and x.status != "unclear" for x in updates):
                out.unclear_pending = True
            continue  # an unclear reading is never stored per turn; the 3rd one is (unclear.py)
        if is_pending:
            out.answered_pending = True
        old = by_fact.get(u.fact_key)
        if old is not None and old.value == u.value and old.status == u.status:
            if turn_id not in old.source_turn_ids:
                old.source_turn_ids = [*old.source_turn_ids, turn_id]
            out.reconfirmed.append(old)
            continue
        new = Finding(
            id=uuid.uuid4(), session_id=session_id, fact_key=u.fact_key, kind=u.kind, value=u.value,
            value_text_en=u.value_text_en, status=u.status, source_turn_ids=[turn_id], delete_after=delete_after,
        )
        out.created.append(new)
        if old is not None:
            old.superseded_by = new.id
            out.superseded.append(old)
        by_fact[u.fact_key] = new
    return out
