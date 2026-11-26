from datetime import timedelta

from pytest_bdd import given, parsers, scenarios, then, when
from sqlalchemy import text

from app.common.prompts import load_prompts
from tests.conftest import Interviewee

scenarios("002_us3_completion.feature")


def answer_all(p: Interviewee, limit: int = 20) -> dict:
    body: dict = {}
    for _ in range(limit):
        body = p.say("nahi").json()
        if body["status"] == "RECAP":
            return body
    raise AssertionError("never reached recap")


@given(parsers.parse('a patient in "{lang}" who has answered every question'), target_fixture="ctx")
def all_answered(interviewee: Interviewee, lang: str) -> dict:
    interviewee.through_demographics(lang)
    interviewee.start()
    interviewee.say("sir dard hai")
    return {"p": interviewee, "last": answer_all(interviewee)}


@then("a recap is spoken in Hindi")
def recap_hi(ctx: dict) -> None:
    cap = ctx["last"]["recap"]["caption"]
    assert cap.startswith(load_prompts("hi")["recap_intro"]) and "सिर दर्द" in cap
    assert cap.endswith(load_prompts("hi")["recap_confirm"])


@when("the patient confirms the recap")
def confirm(ctx: dict) -> None:
    ctx["done"] = ctx["p"].post("/recap/confirm", json={"confirmed": True}).json()


@then("a 3-digit token is shown and its readout is in Hindi")
def token(ctx: dict) -> None:
    d = ctx["done"]
    assert d["status"] == "COMPLETE" and len(d["token"]) == 3 and d["token"].isdigit()
    assert d["token_caption"] == load_prompts("hi")["token_readout"].format(token=d["token"])


@given(parsers.parse('a patient in "{lang}" midway through the interview'), target_fixture="ctx")
def midway(interviewee: Interviewee, lang: str) -> dict:
    interviewee.through_demographics(lang)
    interviewee.start()
    interviewee.say("bukhar hai")
    pending = interviewee.say("teen din se").json()["prompt"]
    return {"p": interviewee, "pending": pending}


@when("they reopen the session later")
def reopen(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    ctx["findings_before"] = ctx["p"].findings(db)
    ctx["resumed"] = ctx["p"].get().json()


@then("the same pending question is asked again and nothing is lost")
def same(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    r = ctx["resumed"]
    assert r["status"] == "INTERVIEW" and r["prompt"]["question_id"] == ctx["pending"]["question_id"] == "q03:fever"
    assert r["elapsed_seconds"] >= 0 and r["time_limit_seconds"] == 480
    assert ctx["p"].findings(db) == ctx["findings_before"]


@given(parsers.parse('a patient in "{lang}" who reported chest pain {minutes:d} minutes ago'), target_fixture="ctx")
def late(interviewee: Interviewee, lang: str, minutes: int, db) -> dict:  # type: ignore[no-untyped-def]
    interviewee.through_demographics(lang)
    interviewee.start()
    assert interviewee.say("seene mein dard hai").json()["prompt"]["question_id"] == "q02:chest_pain"
    with db.begin() as conn:
        conn.execute(text("update intake_session set interview_started_at = interview_started_at - :d, "
                          "last_activity_at = now() where id = :i"), {"d": timedelta(minutes=minutes), "i": interviewee.id})
    return {"p": interviewee}


@when("the patient answers the next question")
def answer_next(ctx: dict) -> None:
    ctx["next"] = ctx["p"].say("kal se").json()


@then("the next question is a safety question")
def safety(ctx: dict) -> None:
    assert ctx["next"]["prompt"]["question_id"] == "q08"


@then("after the safety and concern questions the recap follows")
def then_recap(ctx: dict) -> None:
    asked = []
    body = ctx["next"]
    while body["status"] == "INTERVIEW":
        asked.append(body["prompt"]["question_id"])
        body = ctx["p"].say("nahi").json()
    assert asked == ["q08", "q09", "q11", "q15"] and body["status"] == "RECAP"


@then('questions never reached are marked "not asked"')
def not_asked(ctx: dict, db) -> None:  # type: ignore[no-untyped-def]
    with db.connect() as conn:
        facts = set(conn.execute(text("select fact_key from finding where status='not_asked' and session_id=:s"),
                                 {"s": ctx["p"].id}).scalars())
    assert {"chest_pain.severity", "chest_pain.radiation", "sweating.present", "history.heart_attack_stroke"} <= facts
