"""Contract: POST /sessions/{id}/speaker (FR-006, FR-007)."""

from tests.conftest import Patient, stt


def test_patient_role(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    r = patient.speaker("patient")
    assert r.json() == {"role": "patient", "relation": None, "status": "SPEAKER_ROLE", "next_prompt_id": "consent"}


def test_caregiver_with_relation(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    assert patient.speaker("caregiver", "father").json()["relation"] == "father"
    assert patient.get().json()["caregiver_relation"] == "father"


def test_caregiver_default_relation_other(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    assert patient.speaker("caregiver").json()["relation"] == "other"


def test_by_voice(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    r = patient.post("/speaker", files={"audio": ("a.webm", stt("Mere bete ke liye"), "audio/webm")})
    assert r.json()["role"] == "caregiver" and r.json()["relation"] == "son"


def test_unclear_voice_asks_for_tap(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    r = patient.post("/speaker", files={"audio": ("a.webm", stt("hmm"), "audio/webm")})
    assert r.status_code == 422 and r.json()["detail"]["needs_tap"] is True
    assert patient.get().json()["status"] == "LANGUAGE"


def test_no_caregiver_dead_end(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    r = patient.post("/speaker", json={"role": "patient", "no_caregiver": True})
    assert r.json()["status"] == "DECLINED"
    assert patient.consent().status_code == 409


def test_speaker_needs_language_first_and_not_after_consent(patient: Patient) -> None:
    patient.scan()
    assert patient.speaker().status_code == 409
    patient.choose_language("hi")
    patient.speaker()
    patient.consent()
    assert patient.speaker("caregiver", "son").status_code == 409


def test_invalid_relation_422(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    assert patient.speaker("caregiver", "neighbour").status_code == 422
