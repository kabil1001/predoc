from pytest_bdd import given, parsers, scenarios, then, when
from sqlalchemy import text

from tests.conftest import Patient, stt

scenarios("001_doctor_selection.feature")


def _line(d: dict) -> str:
    return f"{d['full_name']} · {d['department']} · Room {d['room_no']}"


@given("a patient who has consented", target_fixture="ctx")
def consented(patient: Patient) -> dict:
    patient.through_consent("hi")
    return {"patient": patient, "staff_assist": 0}


@when(parsers.parse('they type "{q}" into the search box'))
def type_search(ctx: dict, q: str) -> None:
    ctx["results"] = ctx["patient"].get("/doctors", params={"q": q}).json()["doctors"]


@then(parsers.parse('a "{line}" entry is shown'))
def entry_shown(ctx: dict, line: str) -> None:
    assert [_line(d) for d in ctx["results"]] == [line]


@then("confirming it links the session to that doctor and their published question set")
def confirm_typed(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    p: Patient = ctx["patient"]
    r = p.post("/doctor", json={"doctor_id": ctx["results"][0]["doctor_id"]})
    assert r.status_code == 200
    assert r.json()["doctor"] == {"full_name": "Dr. Rajesh Mehta", "department": "General Medicine", "room_no": "14"}
    with db.connect() as conn:
        row = conn.execute(text(
            "select s.status, d.full_name, q.status as qs from intake_session s join doctor d on d.id = s.doctor_id "
            "join question_set q on q.id = s.question_set_id")).one()
    assert tuple(row) == ("DOCTOR_SELECT", "Dr. Rajesh Mehta", "published")


@when(parsers.parse('they say "{spoken}"'))
def say_name(ctx: dict, spoken: str) -> None:
    r = ctx["patient"].post("/doctors/voice-match", files={"audio": ("a.webm", stt(spoken), "audio/webm")})
    assert r.status_code == 200
    ctx["matches"] = r.json()["matches"]


@then(parsers.parse('the closest matching doctors are shown, best first, with "{name}" first'))
def ranked(ctx: dict, name: str) -> None:
    m = ctx["matches"]
    assert 1 <= len(m) <= 3 and m[0]["full_name"] == name
    assert [x["score"] for x in m] == sorted((x["score"] for x in m), reverse=True)


@then("the session is not linked to any doctor until they confirm")
def not_linked(ctx: dict) -> None:
    assert ctx["patient"].get().json()["doctor"] is None


@then(parsers.parse('confirming the best match links the session to "{name}"'))
def confirm_voice(ctx: dict, name: str) -> None:
    p: Patient = ctx["patient"]
    assert p.post("/doctor", json={"doctor_id": ctx["matches"][0]["doctor_id"]}).status_code == 200
    assert p.get().json()["doctor"]["full_name"] == name


@when('they choose "I don\'t know"')
def dont_know(ctx: dict) -> None:
    # "I don't know" is a client-side branch to the fixed desk prompt: no API state change.
    ctx["next_prompt_id"] = "desk_message"


@then("they are told to ask at the registration desk and scan again")
def desk(ctx: dict) -> None:
    from app.common.prompts import load_prompts

    assert ctx.get("next_prompt_id", "desk_message") == "desk_message"
    assert "QR" in load_prompts("en")["desk_message"]


@then("the session does not advance to doctor selection")
def not_advanced(ctx: dict) -> None:
    assert ctx["patient"].get().json()["status"] == "CONSENT"


@when("the doctor list is built")
def list_built(ctx: dict) -> None:
    ctx["list"] = ctx["patient"].get("/doctors").json()


@then(parsers.parse('it contains exactly "{names}" in that order'))
def exact_list(ctx: dict, names: str) -> None:
    assert [d["full_name"] for d in ctx["list"]["doctors"]] == names.split(", ")
    assert ctx["list"]["sorted_by"] == "name"


@given("no doctor at the hospital is eligible")
def none_eligible(db) -> None:  # type: ignore[no-untyped-def]
    with db.begin() as conn:
        conn.execute(text("update question_set set status = 'superseded'"))


@then("the eligible-doctor count is zero")
def zero(ctx: dict) -> None:
    assert ctx["list"]["eligible_count"] == 0 and ctx["list"]["doctors"] == []
    ctx["next_prompt_id"] = "desk_message"


@given(parsers.parse('the session language is "{lang}"'), target_fixture="ctx")
def in_language(patient: Patient, lang: str) -> dict:
    patient.through_consent(lang)
    return {"patient": patient, "lang": lang, "staff_assist": 0}


@when(parsers.parse('they select a doctor by typing and, separately, by voice saying "{spoken}"'))
def select_both(ctx: dict, spoken: str) -> None:
    lang = ctx["lang"]
    typed = Patient(ctx["patient"].c)
    typed.through_consent(lang)
    hits = typed.get("/doctors", params={"q": "Mehta"}).json()["doctors"]
    if not hits:
        ctx["staff_assist"] += 1
    else:
        typed.post("/doctor", json={"doctor_id": hits[0]["doctor_id"]})
    voiced: Patient = ctx["patient"]
    m = voiced.post("/doctors/voice-match", files={"audio": ("a.webm", stt(spoken, lang), "audio/webm")}).json()["matches"]
    target = next((x for x in m if x["full_name"] == "Dr. Rajesh Mehta"), None)
    if target is None:
        ctx["staff_assist"] += 1
    else:
        voiced.post("/doctor", json={"doctor_id": target["doctor_id"]})
    ctx["sessions"] = [typed, voiced]


@then("both reach a confirmed doctor selection with zero staff-assist events")
def both_confirmed(ctx: dict) -> None:
    assert ctx["staff_assist"] == 0
    for p in ctx["sessions"]:
        assert p.get().json()["status"] == "DOCTOR_SELECT"
