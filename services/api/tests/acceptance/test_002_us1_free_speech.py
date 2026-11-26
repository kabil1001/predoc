from pytest_bdd import given, parsers, scenarios, then, when

from app.ai.guardrails import find_condition_terms
from app.common.prompts import load_prompts
from tests.conftest import Interviewee

scenarios("002_us1_free_speech.feature")


@given(parsers.parse('a patient in "{lang}" who has reached the interview'), target_fixture="ctx")
def at_interview(interviewee: Interviewee, lang: str) -> dict:
    interviewee.through_demographics(lang)
    opening = interviewee.start()
    assert opening["status"] == "INTERVIEW" and opening["prompt"]["question_id"] == "q01"
    return {"p": interviewee, "lang": lang, "last": opening}


@given("the patient has reported a fever")
def has_fever(ctx: dict) -> None:
    ctx["last"] = ctx["p"].say("bukhar hai").json()  # offline model: Hinglish keyword
    assert ctx["last"]["prompt"]["question_id"] == "q02:fever"


@when(parsers.parse('the patient says "{words}"'))
def says(ctx: dict, words: str) -> None:
    ctx["before"] = ctx["last"]
    r = ctx["p"].say(words)
    assert r.status_code == 200, r.text
    ctx["last"] = r.json()


@then("fever and chest pain are recorded as findings linked to that turn")
def recorded(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    f = ctx["p"].findings(db)
    assert f["fever.present"]["value"] is True and f["chest_pain.present"]["value"] is True
    assert f["fever.present"]["source_turn_ids"] == f["chest_pain.present"]["source_turn_ids"]
    assert f["fever.present"]["source_turn_ids"]


@then("the next question is one short question in Hindi from the doctor's set")
def one_question(ctx: dict) -> None:
    prompt = ctx["last"]["prompt"]
    assert prompt["question_id"] == "q02:chest_pain"  # most important symptom first (FR-013)
    assert prompt["caption"].count("?") == 1
    assert any(0x0900 <= ord(c) <= 0x097F for c in prompt["caption"])


@then('the reply starts with the fixed "doctor will explain" line in Hindi')
def fixed_line(ctx: dict) -> None:
    assert ctx["last"]["prompt"]["caption"].startswith(load_prompts("hi")["doctor_will_explain"])


@then("the reply names no condition")
def no_condition(ctx: dict) -> None:
    assert not find_condition_terms(ctx["last"]["prompt"]["caption"], "hi")


@then("the same question is asked again")
def same_again(ctx: dict) -> None:
    assert ctx["last"]["prompt"]["question_id"] == ctx["before"]["prompt"]["question_id"]


@when(parsers.parse('the patient says the "repeat" phrase "{phrase}"'))
def say_repeat(ctx: dict, phrase: str, db) -> None:  # type: ignore[no-untyped-def]
    ctx["findings_before"] = ctx["p"].findings(db)
    says(ctx, phrase)


@then("the same question is asked again with nothing recorded")
def repeated(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    assert ctx["last"]["prompt"]["question_id"] == ctx["before"]["prompt"]["question_id"]
    assert ctx["p"].findings(db).keys() == ctx["findings_before"].keys()


@when(parsers.parse('the patient says the "don\'t know" phrase "{phrase}"'))
def say_dont_know(ctx: dict, phrase: str) -> None:
    says(ctx, phrase)


@then("that question is recorded as not answered and the interview moves on")
def moved_on(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    assert ctx["p"].findings(db)["fever.duration"]["status"] == "not_answered"
    assert ctx["last"]["prompt"]["question_id"] == "q03:fever"
