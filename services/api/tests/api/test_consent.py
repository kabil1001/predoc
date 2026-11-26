"""Contract tests: POST /sessions/{id}/consent (FR-003…FR-005, Article IV)."""

from sqlalchemy import text

from tests.conftest import Patient, stt


def _at_consent(p: Patient, lang: str = "hi") -> None:
    p.scan()
    p.choose_language(lang)
    p.speaker()


def test_consent_given_by_tap(patient: Patient, db) -> None:  # type: ignore[no-untyped-def]
    _at_consent(patient)
    r = patient.consent(True, "tap")
    assert r.status_code == 200
    assert r.json() == {"status": "CONSENT", "next_prompt_id": "doctor_question"}
    with db.connect() as conn:
        row = conn.execute(text(
            "select language, consent_text_version, method, given, audio_s3_key, created_at from consent")).one()
    assert row.language == "hi" and row.method == "tap" and row.given is True
    assert row.consent_text_version == "consent-v1" and row.audio_s3_key is None and row.created_at


def test_consent_given_by_voice_stores_clip(patient: Patient, db, settings) -> None:  # type: ignore[no-untyped-def]
    _at_consent(patient)
    r = patient.post("/consent", data={"given": "true", "method": "voice"},
                     files={"audio": ("c.webm", stt("haan theek hai"), "audio/webm")})
    assert r.status_code == 200
    with db.connect() as conn:
        key = conn.execute(text("select audio_s3_key from consent")).scalar_one()
    assert key and key.startswith("audio/") and key.endswith("/consent.webm")
    assert (settings.local_blob_dir / key).exists()


def test_declined_voice_clip_is_not_stored(patient: Patient, db, settings) -> None:  # type: ignore[no-untyped-def]
    _at_consent(patient)
    r = patient.post("/consent", data={"given": "false", "method": "voice"},
                     files={"audio": ("c.webm", stt("nahi"), "audio/webm")})
    assert r.json()["status"] == "DECLINED"
    with db.connect() as conn:
        assert conn.execute(text("select audio_s3_key from consent")).scalar_one() is None
    assert not settings.local_blob_dir.exists() or not any(settings.local_blob_dir.rglob("*.*"))


def test_consent_requires_speaker_step(patient: Patient) -> None:
    patient.scan()
    patient.choose_language("hi")
    assert patient.consent().status_code == 409


def test_consent_only_once(patient: Patient) -> None:
    _at_consent(patient)
    assert patient.consent().status_code == 200
    assert patient.consent(False).status_code == 409


def test_post_consent_steps_blocked_before_consent(patient: Patient) -> None:
    """Nothing microphone-dependent works until consent is given (Article IV)."""
    _at_consent(patient)
    assert patient.get("/doctors").status_code == 409
    clip = ("a.webm", stt("Rao madam"), "audio/webm")
    assert patient.post("/doctors/voice-match", files={"audio": clip}).status_code == 409
    assert patient.post("/demographics", json={"name": "A", "age": 30, "sex": "male"}).status_code == 409
