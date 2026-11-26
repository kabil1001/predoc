"""T025 unclear-answer escalation (FR-008; research.md §4)."""

from sqlalchemy import text

from app.common.prompts import load_prompts
from tests.conftest import Interviewee


def _pending(db, sid: str) -> tuple[str, int]:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        r = conn.execute(text("select pending_question_id, pending_attempts from intake_session where id=:i"), {"i": sid}).one()
    return r[0], r[1]


def test_three_step_escalation(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    interviewee.say("bukhar hai")  # now asking q02:fever (duration)

    p1 = interviewee.say("hmm", confidence=0.2).json()["prompt"]
    assert p1["question_id"] == "q02:fever" and p1["input"] == "voice"
    assert p1["caption"].startswith(load_prompts("hi")["unclear_retry"])
    assert _pending(db, interviewee.id) == ("q02:fever", 1)

    p2 = interviewee.say("", confidence=0.0).json()["prompt"]
    assert p2["input"] == "voice_or_tap" and p2["tap_options"]
    assert {o["value"] for o in p2["tap_options"]} >= {"duration:1-3 days", "dont_know"}
    assert _pending(db, interviewee.id) == ("q02:fever", 2)

    p3 = interviewee.say("...", confidence=0.1).json()["prompt"]
    assert p3["question_id"] == "q03:fever" and p3["input"] == "voice"
    assert interviewee.findings(db)["fever.duration"]["status"] == "unclear"
    assert _pending(db, interviewee.id) == ("q03:fever", 0)


def test_tap_on_second_attempt_answers(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    interviewee.say("bukhar hai")
    interviewee.say("hmm", confidence=0.1)
    interviewee.say("hmm", confidence=0.1)
    body = interviewee.tap("duration:1-3 days", "q02:fever").json()
    assert body["prompt"]["question_id"] == "q03:fever"
    f = interviewee.findings(db)["fever.duration"]
    assert f["status"] == "answered" and f["value"] == "1-3 days"
    with db.connect() as conn:
        tap_turn = conn.execute(text("select input_method, audio_s3_key, stt_confidence from turn "
                                     "where speaker='patient' order by seq desc limit 1")).one()
    assert tuple(tap_turn) == ("tap", None, None)


def test_clear_answer_resets_attempts(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    interviewee.say("bukhar hai")
    interviewee.say("hmm", confidence=0.1)
    interviewee.say("teen din se")
    assert _pending(db, interviewee.id) == ("q03:fever", 0)
