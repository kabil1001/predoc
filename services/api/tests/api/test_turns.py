"""Contract: POST /sessions/{id}/interview and POST /sessions/{id}/turns (002 contracts/patient-api.md)."""

import base64

from sqlalchemy import text

from app.common.prompts import load_prompts
from tests.conftest import FakeTurnModel, Interviewee, model_says, stt


def test_turns_409_before_interview(interviewee: Interviewee) -> None:
    interviewee.through_demographics()
    assert interviewee.say("bukhar").status_code == 409
    interviewee.start()
    assert interviewee.say("bukhar").status_code == 200


def test_start_requires_doctor_and_demographics(interviewee: Interviewee) -> None:
    interviewee.scan()
    assert interviewee.post("/interview").status_code == 409


def test_continue_shape(interviewee: Interviewee) -> None:
    interviewee.through_demographics()
    interviewee.start()
    body = interviewee.say("bukhar hai").json()
    assert set(body) >= {"status", "prompt", "urgent_alert", "elapsed_seconds", "time_limit_seconds"}
    assert body["time_limit_seconds"] == 480 and body["urgent_alert"] is False
    p = body["prompt"]
    assert set(p) >= {"caption", "question_id", "input"} and p["input"] == "voice" and "tap_options" not in p


def test_clip_too_large_413(interviewee: Interviewee) -> None:
    interviewee.through_demographics()
    interviewee.start()
    r = interviewee.post("/turns", files={"audio": ("a.webm", b"0" * 2_000_000, "audio/webm")})
    assert r.status_code == 413


def test_tap_not_offered_422(interviewee: Interviewee) -> None:
    interviewee.through_demographics()
    interviewee.start()
    assert interviewee.tap("yes").status_code == 422


def test_audio_is_stored_and_turns_persisted(interviewee: Interviewee, db, settings) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    interviewee.say("bukhar hai")
    with db.connect() as conn:
        rows = conn.execute(text("select speaker, input_method, audio_s3_key, stt_confidence, question_id, text_original "
                                 "from turn order by seq")).mappings().all()
    patient = [r for r in rows if r["speaker"] == "patient"]
    assert len(patient) == 1 and patient[0]["input_method"] == "voice" and patient[0]["question_id"] == "q01"
    assert (settings.local_blob_dir / patient[0]["audio_s3_key"]).exists()
    assert [r["question_id"] for r in rows if r["speaker"] == "predoc"] == ["q02:fever"]


def test_model_timeout_503_and_nothing_persisted(interviewee: Interviewee, fake_model: FakeTurnModel, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    fake_model.script.append("unavailable")
    r = interviewee.say("kuch bhi")
    assert r.status_code == 503 and r.json()["detail"] == {"retry": True}
    with db.connect() as conn:
        assert conn.execute(text("select count(*) from turn")).scalar_one() == 0


def test_whitelist_rejects_unknown_question(interviewee: Interviewee, fake_model: FakeTurnModel) -> None:
    """The model picks a question outside the allowed list → planner default, doctor's own wording."""
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append(model_says("I have fever", [{"fact_key": "fever.present", "kind": "positive", "value": True}],
                                        next_question_id="q99_made_up", reply_text="क्या आप शराब पीते हैं?"))
    p = interviewee.say("bukhar hai").json()["prompt"]
    assert p["question_id"] == "q02:fever"
    assert p["caption"] == "यह तकलीफ़ कब से है?"


def test_model_wording_used_when_safe(interviewee: Interviewee, fake_model: FakeTurnModel) -> None:
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append(model_says("I have fever", [{"fact_key": "fever.present", "kind": "positive", "value": True}],
                                        next_question_id="q02:fever", reply_text="अच्छा। बुखार कब से है?"))
    assert interviewee.say("bukhar hai").json()["prompt"]["caption"] == "अच्छा। बुखार कब से है?"


def test_condition_name_in_model_reply_is_replaced(interviewee: Interviewee, fake_model: FakeTurnModel) -> None:
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append(model_says("chest pain", [{"fact_key": "chest_pain.present", "kind": "positive", "value": True}],
                                        next_question_id="q02:chest_pain", reply_text="यह हार्ट अटैक हो सकता है। कब से है?"))
    caption = interviewee.say("seene mein dard").json()["prompt"]["caption"]
    assert "हार्ट अटैक" not in caption and caption == "यह तकलीफ़ कब से है?"


def test_medicine_question_gets_fixed_reply_and_is_recorded(interviewee: Interviewee, fake_model: FakeTurnModel, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append(model_says("Should I stop my BP tablet?", asks_medicine=True, reply_text="हाँ, बंद कर दीजिए"))
    caption = interviewee.say("kya main BP ki goli band kar doon?").json()["prompt"]["caption"]
    assert caption.startswith(load_prompts("hi")["ask_doctor_medicines"]) and "बंद कर दीजिए" not in caption
    with db.connect() as conn:
        intents = conn.execute(text("select intents from turn where speaker='patient'")).scalar_one()
    assert intents["asks_medicine"] is True  # the doctor can see it was asked (spec edge case)


def test_refusal_falls_back_to_default_question(interviewee: Interviewee, fake_model: FakeTurnModel, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append("refuse")
    body = interviewee.say("kuch").json()
    assert body["prompt"]["question_id"] == "q01"
    with db.connect() as conn:
        assert conn.execute(text("select low_fidelity from turn where speaker='patient'")).scalar_one() is True


def test_low_fidelity_flagged(interviewee: Interviewee, fake_model: FakeTurnModel, db) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics("hi")
    interviewee.start()
    fake_model.script.append(model_says("Fever for five days", [{"fact_key": "fever.present", "kind": "positive", "value": True}]))
    interviewee.say("teen din se bukhar")
    with db.connect() as conn:
        assert conn.execute(text("select low_fidelity from turn where speaker='patient'")).scalar_one() is True


def test_model_request_has_allowed_list_history_and_no_extra_questions(interviewee: Interviewee, fake_model: FakeTurnModel) -> None:
    interviewee.through_demographics("hi")
    interviewee.start()
    interviewee.say("bukhar hai")
    interviewee.say("teen din se")
    req = fake_model.requests[-1]
    assert [q.id for q in req.allowed][0] == "q03:fever" or req.pending.id == "q02:fever"
    assert len(req.allowed) <= 5 and req.history and req.lang == "hi"
    assert "q15" in req.question_set_block and "<patient_answer>" in req.user_message()


def test_feels_very_unwell_raises_urgent_alert(interviewee: Interviewee, fake_model: FakeTurnModel) -> None:
    interviewee.through_demographics("en")
    interviewee.start()
    fake_model.script.append(model_says("I feel very unwell", feels_very_unwell=True))
    assert interviewee.say("I feel very unwell", "en").json()["urgent_alert"] is True


def test_reply_audio_base64_when_provider_produces_audio(interviewee: Interviewee, client) -> None:  # type: ignore[no-untyped-def]
    class AudioSpeech:
        produces_audio, needs_normalised_audio = True, False

        async def transcribe(self, audio, lang_hint=None):  # type: ignore[no-untyped-def]
            from app.speech.fake import FakeSpeechProvider
            return await FakeSpeechProvider().transcribe(audio, lang_hint)

        async def synthesize(self, text_, lang, voice=None):  # type: ignore[no-untyped-def]
            return b"OGG" + text_.encode()

    interviewee.through_demographics("hi")
    client.app.state.speech = AudioSpeech()
    p = interviewee.start()["prompt"]
    assert base64.b64decode(p["audio_base64"]).startswith(b"OGG")
    _ = stt
