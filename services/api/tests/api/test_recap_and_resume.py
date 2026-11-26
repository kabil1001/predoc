"""Contract: POST /recap/confirm, GET /sessions/{id} extensions, Idempotency-Key, input-mode (T054)."""

from sqlalchemy import text

from tests.conftest import Interviewee


def _to_recap(p: Interviewee, lang: str = "hi") -> None:
    p.through_demographics(lang)
    p.start()
    p.say("sir dard hai")
    for _ in range(20):
        if p.say("nahi").json()["status"] == "RECAP":
            return
    raise AssertionError("no recap")


def test_confirm_true_gives_token(interviewee: Interviewee) -> None:
    _to_recap(interviewee)
    body = interviewee.post("/recap/confirm", json={"confirmed": True}).json()
    assert body["status"] == "COMPLETE" and body["token"] == "001"


def test_confirm_false_goes_back_to_interview_then_recap(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    _to_recap(interviewee)
    body = interviewee.post("/recap/confirm", json={"confirmed": False}).json()
    assert body["status"] == "INTERVIEW" and body["prompt"]["question_id"] == "correction"
    again = interviewee.say("sir dard do din se hai").json()
    assert again["status"] == "RECAP"
    assert interviewee.findings(db)["headache.duration"]["value"] == "2 day"


def test_confirm_409_outside_recap(interviewee: Interviewee) -> None:
    interviewee.through_demographics()
    interviewee.start()
    assert interviewee.post("/recap/confirm", json={"confirmed": True}).status_code == 409


def test_get_session_per_status(interviewee: Interviewee) -> None:
    _to_recap(interviewee)
    assert interviewee.get().json()["recap"]["caption"]
    interviewee.post("/recap/confirm", json={"confirmed": True})
    done = interviewee.get().json()
    assert done["status"] == "COMPLETE" and done["token"] == "001" and done["token_caption"]


def test_idempotency_key_replays_without_new_turn(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    first = interviewee.say("bukhar hai", key="k-1").json()
    second = interviewee.say("bukhar hai", key="k-1").json()
    assert first == second
    with db.connect() as conn:
        assert conn.execute(text("select count(*) from turn where speaker='patient'")).scalar_one() == 1


def test_input_mode_tap(interviewee: Interviewee) -> None:
    interviewee.through_demographics("en")
    interviewee.start()
    body = interviewee.post("/input-mode", json={"input_mode": "tap"}).json()
    p = body["prompt"]
    assert p["input"] == "voice_or_tap" and any(o["value"] == "symptom:fever" for o in p["tap_options"])
    assert interviewee.tap("symptom:fever", "q01").json()["prompt"]["question_id"] == "q02:fever"


def test_abandoned_after_30_minutes_idle(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    with db.begin() as conn:
        conn.execute(text("update intake_session set last_activity_at = now() - interval '31 minutes'"))
    assert interviewee.get().json()["status"] == "ABANDONED"
    assert interviewee.say("bukhar").status_code == 409
