"""Interview planner (PREDOC_TECHNICAL_SPEC.md §4.2): T028 core, T044 priority bands, T057 time limit."""

from pathlib import Path

import pytest
import yaml

from app.intake.planner import FindingView, PlannerInput, plan
from app.intake.question_set import LoadedSet, QuestionDef

SEED = Path(__file__).resolve().parents[4] / "seed"


@pytest.fixture(scope="module")
def qset() -> LoadedSet:
    data = yaml.safe_load((SEED / "starter-sets" / "general-medicine.yaml").read_text("utf-8"))
    qs = tuple(
        QuestionDef(key=q["id"], group=q["group"], symptom_keys=tuple(q.get("symptom_keys", [])), fact_key=q["fact_key"],
                    answer_type=q["answer_type"], choices=None, always_ask=q["always_ask"], locked=q["locked"],
                    condition=q.get("condition"), priority=q["priority"], text=q["text"])
        for q in data["questions"]
    )
    import uuid
    return LoadedSet(id=uuid.uuid4(), questions=qs, history_relevance=data["history_relevance"])


def f(fact_key: str, value=True, kind: str = "positive", status: str = "answered") -> FindingView:  # type: ignore[no-untyped-def]
    return FindingView(fact_key=fact_key, kind=kind, value=value, status=status)


def run(qset: LoadedSet, findings=(), elapsed: float = 0, age: float | None = 40, sex: str | None = "male"):  # type: ignore[no-untyped-def]
    return plan(PlannerInput(qset=qset, findings=list(findings), elapsed_s=elapsed, age=age, sex=sex))


def ids(p) -> list[str]:  # type: ignore[no-untyped-def]
    return [q.id for q in p.allowed]


# ---- T028 core ------------------------------------------------------------------------------

def test_starts_with_opening_question(qset: LoadedSet) -> None:
    p = run(qset)
    assert p.default is not None and p.default.id == "q01"
    assert len(p.allowed) <= 5


def test_answered_questions_are_skipped(qset: LoadedSet) -> None:
    p = run(qset, [f("fever.present"), f("fever.duration", "3 days", "symptom_detail")])
    assert "q02:fever" not in ids(p)  # FR-004: duration already given
    assert "q01" not in ids(p)  # a reported symptom answers the opening question
    assert p.default.id == "q03:fever"


def test_unclear_and_dont_know_are_not_reasked(qset: LoadedSet) -> None:
    p = run(qset, [f("fever.present"), f("fever.duration", None, "symptom_detail", "unclear"),
                   f("fever.severity", None, "symptom_detail", "not_answered")])
    assert not {"q02:fever", "q03:fever"} & set(ids(p))


def test_condition_filters_pregnancy(qset: LoadedSet) -> None:
    every = lambda p: {q.id for q in p.all_remaining}  # noqa: E731
    assert "q10" not in every(run(qset, age=40, sex="male"))
    assert "q10" not in every(run(qset, age=60, sex="female"))
    assert "q10" in every(run(qset, age=30, sex="female"))


# ---- T044 priority bands (FR-013, FR-014, FR-015, FR-016, FR-018) ----------------------------

def test_band_order_for_chest_pain(qset: LoadedSet) -> None:
    p = run(qset, [f("chest_pain.present")])
    order = [q.id for q in p.all_remaining]
    # main-symptom follow-ups, then urgent checks, then safety, then history, then concern
    assert order[:3] == ["q02:chest_pain", "q03:chest_pain", "q04"]
    assert order[3:5] == ["q05", "q06"]
    assert order[5:8] == ["q08", "q09", "q11"]
    assert order.index("q12") > order.index("q11")  # rule-relevant history for chest pain
    assert order[-1] == "q15"


def test_most_important_symptom_first_and_cap_three(qset: LoadedSet) -> None:
    findings = [f(f"{s}.present") for s in ("cough", "fever", "headache", "chest_pain", "body_pain")]
    order = [q.id for q in run(qset, findings).all_remaining]
    detailed = {i.split(":")[1] for i in order if i.startswith(("q02:", "q03:"))}
    assert detailed == {"chest_pain", "fever", "headache"}  # top 3 by priority; cough & body pain skipped
    assert order[0] == "q02:chest_pain"


def test_history_only_if_rule_relevant_or_always_ask(qset: LoadedSet) -> None:
    order = [q.id for q in run(qset, [f("fever.present")]).all_remaining]
    assert "q12" not in order  # heart attack/stroke history feeds a chest-pain rule only
    assert {"q13", "q14"} <= set(order)  # always_ask


def test_related_symptom_shared_question_asked_once(qset: LoadedSet) -> None:
    order = [q.id for q in run(qset, [f("chest_pain.present"), f("fever.present")]).all_remaining]
    assert order.count("q06") == 1


def test_safety_minimum_always_present(qset: LoadedSet) -> None:
    order = [q.id for q in run(qset, [f("headache.present")]).all_remaining]
    assert {"q08", "q09", "q11"} <= set(order)


def test_exhausted_when_everything_answered(qset: LoadedSet) -> None:
    findings = [f("headache.present"), f("headache.duration", "2d", "symptom_detail"), f("headache.severity", 5, "symptom_detail"),
                f("medicines.current", "none", "background"), f("allergy.drug", False, "negative"),
                f("conditions.diabetes_bp", "no", "background"), f("history.surgery_admission", False, "negative"),
                f("tobacco_alcohol", "no", "background"), f("concern", "worried", "concern")]
    p = run(qset, findings)
    assert p.allowed == [] and p.default is None and p.exhausted


# ---- T057 time limit (FR-018) -----------------------------------------------------------------

def test_after_eight_minutes_only_safety_then_concern(qset: LoadedSet) -> None:
    p = run(qset, [f("chest_pain.present")], elapsed=481)
    assert p.time_limited
    assert ids(p) == ["q08", "q09", "q11", "q15"]


def test_time_limit_with_safety_done_goes_to_concern(qset: LoadedSet) -> None:
    done = [f("chest_pain.present"), f("medicines.current", "x", "background"), f("allergy.drug", False, "negative"),
            f("conditions.diabetes_bp", "x", "background")]
    assert ids(run(qset, done, elapsed=500)) == ["q15"]


def test_not_reached_lists_what_the_limit_skipped(qset: LoadedSet) -> None:
    p = run(qset, [f("chest_pain.present")], elapsed=481)
    assert {"q02:chest_pain", "q05", "q12"} <= {q.id for q in p.not_reached}
