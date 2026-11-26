"""Contract tests: GET /sessions/{id} (resume, FR-009 expiry)."""

from tests.conftest import Patient, backdate_session


def test_resume_returns_state_and_next_prompt(patient: Patient) -> None:
    patient.scan()
    assert patient.get().json()["next_prompt_id"] == "welcome"
    patient.choose_language("hi")
    body = patient.get().json()
    assert body["status"] == "LANGUAGE" and body["language"] == "hi"
    assert body["next_prompt_id"] == "speaker_question"


def test_expired_session_410(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    patient.scan()
    backdate_session(db, patient.id)
    r = patient.get()
    assert r.status_code == 410
    assert r.json()["detail"] == {"status": "EXPIRED", "next_prompt_id": "session_expired"}
    # Every other endpoint is gone too.
    assert patient.choose_language("hi").status_code == 410


def test_expires_at_local_midnight(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    from sqlalchemy import text

    patient.scan()
    with db.connect() as conn:
        row = conn.execute(text(
            "select (expires_at at time zone 'Asia/Kolkata')::time as local_time, "
            "(expires_at at time zone 'Asia/Kolkata')::date - (started_at at time zone 'Asia/Kolkata')::date as d, "
            "delete_after - created_at as keep from intake_session")).one()
    assert str(row.local_time) == "00:00:00" and row.d == 1
    assert row.keep.days == 180
