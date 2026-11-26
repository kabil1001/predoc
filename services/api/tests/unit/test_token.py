"""T055 token allocation (research.md §11)."""

from sqlalchemy import text

from tests.conftest import Interviewee


def _complete(p: Interviewee) -> str:
    p.through_demographics("en")
    p.start()
    p.say("headache", "en")
    for _ in range(20):
        if p.say("no", "en").json()["status"] == "RECAP":
            break
    return p.post("/recap/confirm", json={"confirmed": True}).json()["token"]


def test_sequential_per_hospital_day(client, seeded) -> None:  # type: ignore[no-untyped-def]
    assert [_complete(Interviewee(client)) for _ in range(3)] == ["001", "002", "003"]


def test_token_null_until_complete(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("en")
    interviewee.start()
    with db.connect() as conn:
        assert conn.execute(text("select token from intake_session")).scalar_one() is None


def test_constraint_blocks_token_on_incomplete_session(interviewee: Interviewee, db) -> None:  # type: ignore[no-untyped-def]
    import pytest
    from sqlalchemy.exc import IntegrityError

    interviewee.through_demographics("en")
    interviewee.start()
    with pytest.raises(IntegrityError), db.begin() as conn:
        conn.execute(text("update intake_session set token='009'"))


def test_race_on_same_number_retries(client, seeded, db, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """Two sessions completing at once: the unique index forces the loser to take the next number."""
    first = _complete(Interviewee(client))
    p = Interviewee(client)
    p.through_demographics("en")
    p.start()
    p.say("headache", "en")
    for _ in range(20):
        if p.say("no", "en").json()["status"] == "RECAP":
            break
    import app.intake.interview as iv

    real_max = iv.func.max
    calls = {"n": 0}

    def stale_max(col):  # type: ignore[no-untyped-def]
        calls["n"] += 1
        if calls["n"] == 1 and getattr(col, "key", "") == "token":
            from sqlalchemy import literal
            return literal(None)  # pretend no token exists yet → "001" collides
        return real_max(col)

    monkeypatch.setattr(iv.func, "max", stale_max)
    second = p.post("/recap/confirm", json={"confirmed": True}).json()["token"]
    assert first == "001" and second == "002"
