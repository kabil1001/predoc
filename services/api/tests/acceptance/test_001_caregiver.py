from pytest_bdd import given, parsers, scenarios, then, when
from sqlalchemy import text

from tests.conftest import Patient

scenarios("001_caregiver.feature")


@given(parsers.parse('a session in "{lang}"'), target_fixture="ctx")
def session_in(patient: Patient, lang: str) -> dict:
    patient.scan()
    patient.choose_language(lang)
    return {"patient": patient}


@when(parsers.parse('the speaker says they are speaking for their young child as "{relation}"'))
def as_caregiver(ctx: dict, relation: str) -> None:
    # By voice ("Mere bete ke liye" style answers are covered in unit tests), here by tap.
    r = ctx["patient"].speaker("caregiver", relation)
    assert r.json()["role"] == "caregiver" and r.json()["relation"] == relation


@when("the parent gives consent")
def parent_consents(ctx: dict) -> None:
    assert ctx["patient"].consent().json()["status"] == "CONSENT"


@then("the intake continues with questions about the child")
def about_child(ctx: dict) -> None:
    p: Patient = ctx["patient"]
    p.pick_doctor("DR-0001")
    body = p.get().json()
    assert body["speaker_role"] == "caregiver"
    # A child under 18 is fine when a caregiver answers.
    r = p.post("/demographics", json={"name": "Aarav", "age": 0.42, "sex": "male"})
    assert r.json()["status"] == "DEMOGRAPHICS"


@then(parsers.parse('the record shows "Answered by: {relation}"'))
def answered_by(ctx: dict, relation: str, db) -> None:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        row = conn.execute(text("select speaker_role, caregiver_relation, patient_age from intake_session")).one()
    assert row.speaker_role == "caregiver" and row.caregiver_relation == relation
    assert float(row.patient_age) == 0.42


@when("the patient cannot answer for themselves and no family member is present")
def no_caregiver(ctx: dict) -> None:
    ctx["resp"] = ctx["patient"].post("/speaker", json={"role": "patient", "no_caregiver": True})


@then("they are told to see the doctor as usual")
def see_usual(ctx: dict) -> None:
    body = ctx["resp"].json()
    assert body["status"] == "DECLINED" and body["next_prompt_id"] == "see_doctor_as_usual"


@then("nothing about the patient is collected")
def nothing(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        row = conn.execute(text("select doctor_id, patient_name, patient_age, patient_sex from intake_session")).one()
    assert tuple(row) == (None, None, None, None)
    assert ctx["patient"].get("/doctors").status_code == 409


@given(parsers.parse('a session in "{lang}" where the patient answers for themselves and consents'), target_fixture="ctx")
def self_consented(patient: Patient, lang: str) -> dict:
    patient.through_consent(lang)
    patient.pick_doctor("DR-0002")
    return {"patient": patient}


@when(parsers.parse("they give an age of {age:d}"))
def give_age(ctx: dict, age: int) -> None:
    ctx["resp"] = ctx["patient"].post("/demographics", json={"name": "Riya", "age": age, "sex": "female"})


@then("they are told a parent or guardian must answer")
def guardian(ctx: dict) -> None:
    assert ctx["resp"].json() == {"status": "DECLINED", "next_prompt_id": "needs_guardian"}
