"""Contract tests: GET /hospitals/{slug}, POST /sessions, POST /language (contracts/patient-api.md)."""

from tests.conftest import Patient, stt


def test_get_hospital(patient: Patient) -> None:
    r = patient.c.get("/api/p/hospitals/city-general")
    assert r.status_code == 200
    body = r.json()
    assert body["name"] == "City General Hospital"
    assert body["local_language"] == "hi"
    assert len(body["languages"]) == 11
    assert body["prompt_audio_base_url"]


def test_unknown_hospital_404(patient: Patient) -> None:
    assert patient.c.get("/api/p/hospitals/nope").status_code == 404


def test_create_session(patient: Patient) -> None:
    body = patient.scan()
    assert set(body) == {"session_id", "session_token", "status"}
    assert body["status"] == "STARTED"


def test_create_session_unknown_hospital(patient: Patient) -> None:
    r = patient.c.post("/api/p/sessions", json={"hospital_slug": "nope"})
    assert r.status_code == 404


def test_session_requires_token(patient: Patient) -> None:
    patient.scan()
    assert patient.c.get(patient.url()).status_code == 401
    assert patient.c.get(patient.url(), headers={"X-Session-Token": "wrong"}).status_code == 403


def test_language_by_tap(patient: Patient) -> None:
    patient.scan()
    r = patient.choose_language("ta")
    assert r.status_code == 200
    assert r.json() == {"language": "ta", "confidence": 1.0, "needs_confirmation": False, "candidates": None}
    assert patient.get().json()["status"] == "LANGUAGE"


def test_language_unsupported(patient: Patient) -> None:
    patient.scan()
    assert patient.choose_language("fr").status_code == 422


def test_language_by_voice_confident(patient: Patient) -> None:
    patient.scan()
    r = patient.post("/language", files={"audio": ("a.webm", stt("haan bolo", "hi", 0.93), "audio/webm")})
    assert r.status_code == 200
    assert r.json()["language"] == "hi"
    assert r.json()["needs_confirmation"] is False


def test_language_by_voice_low_confidence_offers_top_two(patient: Patient) -> None:
    patient.scan()
    clip = stt("namaskar", "mr", 0.55, candidates=[["mr", 0.55], ["hi", 0.40], ["gu", 0.05]])
    r = patient.post("/language", files={"audio": ("a.webm", clip, "audio/webm")})
    body = r.json()
    assert body["needs_confirmation"] is True
    assert body["candidates"] == ["mr", "hi"]
    assert body["language"] is None
    assert patient.get().json()["status"] == "STARTED"  # nothing chosen yet


def test_language_voice_audio_not_stored_before_consent(patient: Patient, settings) -> None:  # type: ignore[no-untyped-def]
    patient.scan()
    patient.post("/language", files={"audio": ("a.webm", stt("haan", "hi"), "audio/webm")})
    assert not settings.local_blob_dir.exists() or not any(settings.local_blob_dir.rglob("*.*"))


def test_language_can_change_any_time(patient: Patient) -> None:
    patient.through_consent("hi")
    assert patient.choose_language("bn").status_code == 200
    body = patient.get().json()
    assert body["language"] == "bn"
    assert body["status"] == "CONSENT"
