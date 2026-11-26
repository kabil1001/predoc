"""T045 findings merge (research.md §6; data-model.md Finding validation rules)."""

import uuid
from datetime import UTC, datetime

from app.ai.schemas import FindingUpdate
from app.intake.findings import merge_findings
from app.intake.models import Finding

NOW = datetime(2026, 11, 26, tzinfo=UTC)
SID = uuid.uuid4()


def upd(fact: str, value, kind: str = "symptom_detail", status: str = "answered") -> FindingUpdate:  # type: ignore[no-untyped-def]
    return FindingUpdate(fact_key=fact, kind=kind, value=value, value_text_en=str(value), status=status,  # type: ignore[arg-type]
                         evidence_quote_en="x")


def merge(active, updates, pending=None):  # type: ignore[no-untyped-def]
    return merge_findings(active, updates, session_id=SID, turn_id=uuid.uuid4(), pending_fact=pending, delete_after=NOW)


def test_correction_supersedes_and_keeps_old() -> None:
    first = merge([], [upd("fever.duration", "3 day")]).created[0]
    out = merge([first], [upd("fever.duration", "2 day")])
    new = out.created[0]
    assert first.superseded_by == new.id and new.value == "2 day" and out.superseded == [first]


def test_same_value_reconfirms_instead_of_duplicating() -> None:
    first = merge([], [upd("fever.present", True, "positive")]).created[0]
    out = merge([first], [upd("fever.present", True, "positive")])
    assert out.created == [] and len(first.source_turn_ids) == 2


def test_negative_only_for_the_asked_question() -> None:
    assert merge([], [upd("sweating.present", False, "negative")], pending="breathlessness.present").created == []
    out = merge([], [upd("sweating.present", False, "negative")], pending="sweating.present")
    assert out.created[0].kind == "negative" and out.answered_pending


def test_unclear_never_stored_per_turn() -> None:
    out = merge([], [upd("fever.duration", None, status="unclear")], pending="fever.duration")
    assert out.created == [] and out.unclear_pending


def test_volunteered_symptom_is_recorded() -> None:
    out = merge([], [upd("dizziness.present", True, "positive")], pending="fever.duration")
    assert out.created[0].fact_key == "dizziness.present" and not out.answered_pending


def test_superseded_findings_are_ignored_when_matching() -> None:
    old = Finding(id=uuid.uuid4(), session_id=SID, fact_key="x", kind="background", value=1, status="answered",
                  source_turn_ids=[], superseded_by=uuid.uuid4(), delete_after=NOW)
    out = merge([old], [upd("x", 1, "background")])
    assert len(out.created) == 1
