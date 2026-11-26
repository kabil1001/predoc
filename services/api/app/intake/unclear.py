"""Unclear-answer escalation and tap options (T033, T063; FR-008; research.md §4, §8).

Attempt 1 unclear → ask again, simply. Attempt 2 → also offer tap options. Attempt 3 → record the
item as `unclear` and move on. A session in tap mode (no speech recognition) always gets options.
"""

from dataclasses import dataclass

from app.common.prompts import load_prompts
from app.intake.planner import QInstance, symptom_vocabulary

LOW_STT_CONFIDENCE = 0.5
DURATION_PRESETS = [("dur_today", "0 day"), ("dur_1_3_days", "1-3 days"), ("dur_4_7_days", "4-7 days"),
                    ("dur_1_4_weeks", "1-4 weeks"), ("dur_over_month", ">1 month")]


@dataclass(frozen=True)
class TapOption:
    value: str
    label: str


def tap_options(q: QInstance | None, lang: str) -> list[TapOption]:
    s = load_prompts(lang)
    dont_know = TapOption("dont_know", s["dont_know_answer"])
    if q is None:
        return [TapOption("skip", s["skip"])]
    at, fact = q.question.answer_type, q.fact_key
    if fact == "chief_complaint":
        syms = sorted(symptom_vocabulary(), key=lambda k: symptom_vocabulary()[k]["priority"])
        return [TapOption(f"symptom:{k}", s[f"sym_{k}"]) for k in syms] + [TapOption("other", s["other_symptom"])]
    if fact == "concern":
        return [TapOption("skip", s["skip"])]
    if at == "duration":
        return [TapOption(f"duration:{v}", s[k]) for k, v in DURATION_PRESETS] + [dont_know]
    if at == "scale_0_10":
        return [TapOption(f"scale:{i}", str(i)) for i in range(11)] + [dont_know]
    if at == "choice" and isinstance(q.question.choices, list):
        return [TapOption(f"choice:{c}", str(c)) for c in q.question.choices] + [dont_know]
    # yes/no and short free-text questions (medicines, allergies, sugar/BP…) — yes/no by tap.
    return [TapOption("yes", s["yes"]), TapOption("no", s["no"]), dont_know]


def tap_to_update(q: QInstance, value: str, lang: str) -> dict | None:
    """Deterministic FindingUpdate fields for a tapped answer (no model call)."""
    if value in ("dont_know", "skip"):
        return {"fact_key": q.fact_key, "kind": "background", "value": None, "value_text_en": "don't know",
                "status": "not_answered"}
    if value.startswith("symptom:"):
        key = value.split(":", 1)[1]
        meta = symptom_vocabulary().get(key)
        if meta is None:
            return None
        return {"fact_key": f"{key}.present", "kind": "positive", "value": True, "value_text_en": meta["label_en"],
                "status": "answered"}
    if value == "other":
        return {"fact_key": "chief_complaint", "kind": "background", "value": "other (tapped)",
                "value_text_en": "other problem (chosen by tap; no detail)", "status": "answered"}
    if value.startswith("duration:"):
        d = value.split(":", 1)[1]
        return {"fact_key": q.fact_key, "kind": "symptom_detail", "value": d, "value_text_en": d, "status": "answered"}
    if value.startswith("scale:"):
        n = int(value.split(":", 1)[1])
        return {"fact_key": q.fact_key, "kind": "symptom_detail", "value": n, "value_text_en": f"{n}/10", "status": "answered"}
    if value.startswith("choice:"):
        c = value.split(":", 1)[1]
        return {"fact_key": q.fact_key, "kind": "background", "value": c, "value_text_en": c, "status": "answered"}
    if value in ("yes", "no"):
        yes = value == "yes"
        return {"fact_key": q.fact_key, "kind": "positive" if yes else "negative", "value": yes,
                "value_text_en": ("yes" if yes else "no") + f" — {q.question.text.get('en', '')}", "status": "answered"}
    return None
