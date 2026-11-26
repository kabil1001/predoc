from pathlib import Path

from pytest_bdd import given, parsers, scenarios, then, when
from sqlalchemy import text

from app.common.prompts import load_prompts
from tests.conftest import Patient, backdate_session

scenarios("001_start_intake.feature")


@given("the City General Hospital QR poster", target_fixture="ctx")
def poster(patient: Patient) -> dict:
    return {"patient": patient}


@when("a patient scans it on an Android phone")
def scan(ctx: dict) -> None:
    ctx["created"] = ctx["patient"].scan()


@then("a new intake session is created without any login")
def created(ctx: dict) -> None:
    assert ctx["created"]["status"] == "STARTED"
    assert ctx["created"]["session_token"]


@then(parsers.parse('after choosing "{lang}" and saying they are the patient the consent message is the "{expected}" text'))
def consent_message(ctx: dict, lang: str, expected: str) -> None:
    p: Patient = ctx["patient"]
    assert p.choose_language(lang).status_code == 200
    assert p.speaker().status_code == 200
    body = p.get().json()
    assert body["next_prompt_id"] == "consent"
    prompts = load_prompts(body["language"])
    assert body["language"] == expected
    ctx["prompts"] = prompts
    assert "6" in prompts["consent"]  # deletion after 6 months is stated (FR-003)


@then("the consent message includes the safety line")
def safety_line(ctx: dict) -> None:
    assert ctx["prompts"]["safety_line"]


@given("a patient who has reached the consent step", target_fixture="ctx")
def at_consent(patient: Patient) -> dict:
    patient.scan()
    patient.choose_language("hi")
    patient.speaker()
    return {"patient": patient}


@when("the patient taps decline")
def decline(ctx: dict) -> None:
    ctx["resp"] = ctx["patient"].consent(given=False)


@then("no audio is recorded or uploaded")
def no_audio(ctx: dict, settings) -> None:  # type: ignore[no-untyped-def]
    blobs = Path(settings.local_blob_dir)
    assert not blobs.exists() or not any(p.is_file() for p in blobs.rglob("*"))


@then("the patient is told they can see the doctor as usual")
def see_as_usual(ctx: dict) -> None:
    assert ctx["resp"].status_code == 200
    assert ctx["resp"].json() == {"status": "DECLINED", "next_prompt_id": "see_doctor_as_usual"}


@then("the consent record shows a decline and nothing else is stored")
def decline_record(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        rows = conn.execute(text("select given, method, audio_s3_key from consent")).all()
        sess = conn.execute(text("select doctor_id, patient_name, patient_age from intake_session")).one()
    assert rows == [(False, "tap", None)]
    assert tuple(sess) == (None, None, None)
    # A declined session can't continue.
    assert ctx["patient"].get("/doctors").status_code == 409


@given("a session that was started the previous day", target_fixture="ctx")
def old_session(patient: Patient, db) -> dict:  # type: ignore[no-untyped-def]
    patient.scan()
    backdate_session(db, patient.id)
    return {"patient": patient}


@when("the patient reopens the same link today")
def reopen(ctx: dict) -> None:
    ctx["resp"] = ctx["patient"].get()


@then("they are told to scan the QR code again")
def scan_again(ctx: dict) -> None:
    assert ctx["resp"].status_code == 410
    assert ctx["resp"].json()["detail"]["next_prompt_id"] == "session_expired"


@when("they start a new scan")
def new_scan(ctx: dict) -> None:
    first: Patient = ctx["patient"]
    ctx["first_id"], ctx["first_headers"] = first.id, dict(first.headers)
    second = Patient(first.c)
    second.scan()
    ctx["second"] = second


@then("a new, independent session is created")
def independent(ctx: dict) -> None:
    second: Patient = ctx["second"]
    assert second.id != ctx["first_id"]
    assert second.get().json()["status"] == "STARTED"
    # Neither token opens the other's session.
    assert second.c.get(f"/api/p/sessions/{ctx['first_id']}", headers=second.headers).status_code == 403


@then("the first session is unchanged")
def first_unchanged(ctx: dict) -> None:
    c = ctx["second"].c
    r = c.get(f"/api/p/sessions/{ctx['first_id']}", headers=ctx["first_headers"])
    assert r.json()["status"] == "SPEAKER_ROLE"
