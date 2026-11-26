"""Contract: POST /sessions/{id}/doctor (FR-014, FR-015)."""

import uuid

from sqlalchemy import text

from tests.conftest import Patient


def _doctor_id(db, code: str) -> str:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        return str(conn.execute(text("select id from doctor where doctor_code = :c"), {"c": code}).scalar_one())


def test_confirm_returns_readback(patient: Patient) -> None:
    patient.through_consent()
    body = patient.pick_doctor("DR-0003")
    assert body == {"status": "DOCTOR_SELECT", "doctor": {"full_name": "Dr. Farah Khan",
                    "department": "General Medicine", "room_no": "15"}, "next_prompt_id": "name_question"}


def test_ineligible_doctor_409(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    patient.through_consent()
    for code in ("DR-0004", "DR-0005", "DR-0006"):
        assert patient.post("/doctor", json={"doctor_id": _doctor_id(db, code)}).status_code == 409
    assert patient.post("/doctor", json={"doctor_id": str(uuid.uuid4())}).status_code == 409


def test_doctor_deactivated_between_list_and_confirm_409(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    patient.through_consent()
    target = _doctor_id(db, "DR-0001")
    with db.begin() as conn:
        conn.execute(text("update doctor set active = false where id = :i"), {"i": target})
    assert patient.post("/doctor", json={"doctor_id": target}).status_code == 409


def test_can_change_doctor_before_demographics(patient: Patient) -> None:
    patient.through_consent()
    patient.pick_doctor("DR-0001")
    patient.pick_doctor("DR-0002")
    assert patient.get().json()["doctor"]["full_name"] == "Dr. Rajesh Mehta"


def test_locks_published_set_at_selection(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    patient.through_consent()
    patient.pick_doctor("DR-0001")
    with db.begin() as conn:
        locked = conn.execute(text("select question_set_id from intake_session")).scalar_one()
        # The doctor republishes later: the in-progress session keeps its set (§8.2).
        conn.execute(text("update question_set set status='superseded' where id = :i"), {"i": locked})
    assert patient.get().json()["status"] == "DOCTOR_SELECT"
    with db.connect() as conn:
        assert conn.execute(text("select question_set_id from intake_session")).scalar_one() == locked
