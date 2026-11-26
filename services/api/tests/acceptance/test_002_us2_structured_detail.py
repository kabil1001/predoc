from pytest_bdd import given, parsers, scenarios, then, when
from sqlalchemy import text

from tests.conftest import FakeTurnModel, Interviewee, model_says

scenarios("002_us2_structured_detail.feature")


@given(parsers.parse('a patient in "{lang}" who has started the interview'), target_fixture="ctx")
def started(interviewee: Interviewee, lang: str, fake_model: FakeTurnModel) -> dict:
    interviewee.through_demographics(lang)
    interviewee.start()
    return {"p": interviewee, "model": fake_model, "asked": []}


def _say(ctx: dict, words: str) -> dict:
    body = ctx["p"].say(words).json()
    ctx["last"] = body
    if "prompt" in body:
        ctx["asked"].append(body["prompt"]["question_id"])
    return body


@when(parsers.parse('the patient instead says "{words}"'))
def says_instead(ctx: dict, words: str) -> None:
    _say(ctx, words)


@when(parsers.parse('the patient says "{words}"'))
def says(ctx: dict, words: str) -> None:
    _say(ctx, words)


@then("the fever duration is recorded from the opening sentence")
def duration_recorded(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    assert ctx["p"].findings(db)["fever.duration"]["value"] == "2 day"


@then("the duration question for fever is never asked")
def never_asked(ctx: dict) -> None:
    for _ in range(3):
        _say(ctx, "haan")
    assert "q02:fever" not in ctx["asked"]


@given("the patient has reported chest pain and answered its follow-ups")
def chest_pain(ctx: dict) -> None:
    _say(ctx, "seene mein dard hai")
    _say(ctx, "kal se")            # q02:chest_pain duration
    _say(ctx, "dard 7 hai")        # q03:chest_pain severity
    assert _say(ctx, "haan, baayen haath mein")["prompt"]["question_id"] == "q05"  # q04 radiation → q05 sweating


@when(parsers.parse('they are asked about sweating and say "{answer}"'))
def no_sweating(ctx: dict, answer: str) -> None:
    ctx["sweat_turn"] = _say(ctx, answer)


@then("a negative finding for sweating is recorded, linked to that answer")
def negative(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    f = ctx["p"].findings(db)["sweating.present"]
    assert f["kind"] == "negative" and f["value"] is False and f["status"] == "answered"
    with db.connect() as conn:
        last_patient_turn = conn.execute(text(
            "select id from turn where session_id=:s and speaker='patient' order by seq desc limit 1"), {"s": ctx["p"].id}).scalar_one()
    assert f["source_turn_ids"] == [last_patient_turn]


@given("the interview has reached the concern question")
def to_concern(ctx: dict) -> None:
    _say(ctx, "sir dard hai")
    for _ in range(12):
        if ctx["last"].get("prompt", {}).get("question_id") == "q15":
            return
        _say(ctx, "nahi")
    raise AssertionError(f"never reached concern: {ctx['asked']}")


@when("the patient answers the concern question")
def concern(ctx: dict) -> None:
    ctx["model"].script.append(model_says(
        "I am worried it will stop me from working; I hope to get relief",
        [{"fact_key": "concern", "kind": "concern", "value": "worried it will stop me working; hopes for relief",
          "value_text_en": "worried it will stop me working; hopes for relief"}]))
    _say(ctx, "mujhe dar hai ki kaam nahi kar paunga, bas aaram chahiye")


@then("it is recorded as a concern finding, translated, and linked to that turn")
def concern_recorded(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    f = ctx["p"].findings(db)["concern"]
    assert f["kind"] == "concern" and "worried" in f["value"] and f["source_turn_ids"]
    with db.connect() as conn:
        en = conn.execute(text("select text_en from turn where id = :i"), {"i": f["source_turn_ids"][0]}).scalar_one()
    assert en.startswith("I am worried")


@given("the patient has reported a fever and is asked how long")
def fever_how_long(ctx: dict) -> None:
    assert _say(ctx, "bukhar hai")["prompt"]["question_id"] == "q02:fever"


@then("dizziness is recorded")
def dizzy(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    assert ctx["p"].findings(db)["dizziness.present"]["value"] is True


@then("the fever duration question is asked again")
def asked_again(ctx: dict) -> None:
    assert ctx["last"]["prompt"]["question_id"] == "q02:fever"
