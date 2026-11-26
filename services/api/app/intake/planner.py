"""Interview planner (PREDOC_TECHNICAL_SPEC.md §4.2; research.md §1).

Deterministic: from the doctor's published set, the findings so far, elapsed time and the
patient's age/sex, it computes which questions may be asked next. The AI may only choose among
(and rephrase) `allowed`; it can never add a question (Constitution Article IX).

Bands, in order (FR-013): main-symptom follow-ups (top 3 symptoms by importance, FR-018) →
urgent checks (related-symptom pertinent negatives, FR-015) → safety minimum (FR-006) →
history that feeds a rule for a present symptom or is always-ask (FR-016) → concern (FR-017).
After 8 minutes only safety and concern remain (FR-018).
"""

from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from app.config import get_settings
from app.intake.question_set import LoadedSet, QuestionDef

TIME_LIMIT_S = 480
MAX_DETAILED_SYMPTOMS = 3
MAX_ALLOWED = 5
COVERED_STATUSES = {"answered", "unclear", "not_answered"}


@dataclass(frozen=True)
class FindingView:
    fact_key: str
    kind: str
    value: Any
    status: str


@dataclass(frozen=True)
class QInstance:
    """A question as asked: templates ("Since when…?") are instantiated once per symptom."""

    id: str
    question: QuestionDef
    fact_key: str
    symptom: str | None
    band: str

    def text(self, lang: str) -> str:
        return self.question.text.get(lang) or self.question.text.get("en", "")


@dataclass
class PlannerInput:
    qset: LoadedSet
    findings: list[FindingView]
    elapsed_s: float
    age: float | None
    sex: str | None


@dataclass
class Plan:
    allowed: list[QInstance]
    all_remaining: list[QInstance]
    not_reached: list[QInstance] = field(default_factory=list)  # dropped only because of the time limit
    time_limited: bool = False

    @property
    def default(self) -> QInstance | None:
        return self.allowed[0] if self.allowed else None

    @property
    def exhausted(self) -> bool:
        return not self.allowed

    def find(self, instance_id: str) -> QInstance | None:
        """Includes questions the time limit dropped: an answer to the question just asked still counts."""
        return next((q for q in [*self.all_remaining, *self.not_reached] if q.id == instance_id), None)


@lru_cache
def symptom_vocabulary() -> dict[str, dict[str, Any]]:
    path: Path = get_settings().seed_dir / "fact-keys.yaml"
    return yaml.safe_load(path.read_text(encoding="utf-8"))["symptoms"]


def present_symptoms(findings: list[FindingView]) -> list[str]:
    """Reported symptoms, most clinically important first."""
    vocab = symptom_vocabulary()
    found = []
    for f in findings:
        if f.fact_key.endswith(".present") and f.status == "answered" and f.kind == "positive" and f.value not in (False, None):
            sym = f.fact_key.removesuffix(".present")
            if sym in vocab and sym not in found:
                found.append(sym)
    return sorted(found, key=lambda s: vocab[s]["priority"])


def _condition_ok(q: QuestionDef, age: float | None, sex: str | None) -> bool:
    c = q.condition or {}
    if "sex" in c and sex is not None and sex != c["sex"]:
        return False
    if age is not None and ("age_min" in c and age < c["age_min"] or "age_max" in c and age > c["age_max"]):
        return False
    return True


def plan(inp: PlannerInput) -> Plan:
    covered = {f.fact_key for f in inp.findings if f.status in COVERED_STATUSES}
    symptoms = present_symptoms(inp.findings)
    detailed = symptoms[:MAX_DETAILED_SYMPTOMS]
    qs = [q for q in inp.qset.questions if _condition_ok(q, inp.age, inp.sex)]
    by_group = lambda g: sorted((q for q in qs if q.group == g), key=lambda q: (not q.locked, q.priority))  # noqa: E731

    ordered: list[QInstance] = []
    seen_facts: set[str] = set()

    def add(q: QuestionDef, band: str, symptom: str | None = None) -> None:
        fact = q.fact_key.replace("{symptom}", symptom) if symptom else q.fact_key
        if fact in covered or fact in seen_facts:
            return
        if q.group == "opening" and symptoms:
            return  # a reported symptom answers "what brings you here"
        seen_facts.add(fact)
        iid = f"{q.key}:{symptom}" if q.is_template and symptom else q.key
        ordered.append(QInstance(id=iid, question=q, fact_key=fact, symptom=symptom, band=band))

    for q in by_group("opening"):
        add(q, "opening")
    for sym in detailed:
        for q in by_group("symptom_followup"):
            if q.is_template:
                add(q, "main_symptom", sym)
            elif sym in q.symptom_keys:
                add(q, "main_symptom")
    for sym in detailed:
        for q in by_group("related_symptom"):
            if sym in q.symptom_keys:
                add(q, "urgent_check")
    for q in by_group("safety"):
        add(q, "safety")
    for q in by_group("history"):
        relevant = any(s in symptoms for s in inp.qset.history_relevance.get(q.fact_key, []))
        if q.always_ask or relevant:
            add(q, "history")
    for q in by_group("concern"):
        add(q, "concern")

    if inp.elapsed_s > TIME_LIMIT_S:
        keep = [q for q in ordered if q.band in ("safety", "concern")]
        return Plan(allowed=keep[:MAX_ALLOWED], all_remaining=keep,
                    not_reached=[q for q in ordered if q.band not in ("safety", "concern")], time_limited=True)
    return Plan(allowed=ordered[:MAX_ALLOWED], all_remaining=ordered)
