"""Deterministic offline turn model for local development and tests without an API key.

It is NOT a substitute for the Claude call in production: it can't translate (non-English
answers are stored with an "[untranslated:<lang>]" marker), and it understands only English,
Hindi/Hinglish keywords and digits. The pipeline picks it when no ANTHROPIC_API_KEY is set
(PREDOC_TURN_MODEL=auto) or when PREDOC_TURN_MODEL=offline.
"""

from app.ai.numbers import duration_in, numbers_in
from app.ai.schemas import FindingUpdate, Intents, TurnResult
from app.ai.turn import RecapRequest, TurnOutcome, TurnRequest
from app.intake.parsing import _words, parse_yes_no
from app.intake.planner import symptom_vocabulary

DIAGNOSIS_CUES = ["what disease", "which disease", "is it serious", "what do i have", "kya bimari", "kaun si bimari",
                  "bimari hai", "बीमारी", "गंभीर", "serious hai", "cancer", "heart attack hai"]
MEDICINE_CUES = ["stop my", "stop the tablet", "stop taking", "should i take", "dawai band", "dawa band", "tablet band",
                 "goli band", "दवा बंद", "दवाई बंद", "change my medicine", "kaun si dawai"]
CORRECTION_CUES = ["actually", "no wait", "sorry i meant", "galti", "nahi nahi", "नहीं नहीं", "matlab"]
UNWELL_CUES = ["very unwell", "can't breathe", "bahut kharab", "बहुत खराब", "behosh ho raha"]

def _has(text: str, cues: list[str]) -> bool:
    t = text.lower()
    return any(c in t for c in cues)

class OfflineTurnModel:
    name = "offline"

    async def turn(self, req: TurnRequest) -> TurnOutcome:
        text = req.utterance.strip()
        low = text.lower()
        english = text if req.lang == "en" else f"[untranslated:{req.lang}] {text}"
        intents = Intents(
            asks_diagnosis=_has(low, DIAGNOSIS_CUES), asks_medicine=_has(low, MEDICINE_CUES),
            correction=_has(low, CORRECTION_CUES), feels_very_unwell=_has(low, UNWELL_CUES),
        )
        findings: list[FindingUpdate] = []

        def add(fact: str, kind: str, value, value_en: str, status: str = "answered") -> None:  # type: ignore[no-untyped-def]
            findings.append(FindingUpdate(fact_key=fact, kind=kind, value=value, value_text_en=value_en,  # type: ignore[arg-type]
                                          status=status, evidence_quote_en=english[:200]))  # type: ignore[arg-type]

        mentioned = [s for s, meta in symptom_vocabulary().items() if any(k.lower() in low for k in meta["keywords"])]
        for sym in mentioned:
            add(f"{sym}.present", "positive", True, symptom_vocabulary()[sym]["label_en"])
        # Which symptom a spoken duration belongs to is ambiguous when several are named, so only
        # attach it when exactly one is (the Claude call resolves this from context).
        dur = duration_in(text)
        owners = {"chief_complaint", "correction"} | ({f"{mentioned[0]}.duration"} if mentioned else set())
        dur_owner_ok = req.pending is not None and req.pending.fact_key in owners
        if dur and len(mentioned) == 1 and dur_owner_ok:
            add(f"{mentioned[0]}.duration", "symptom_detail", f"{dur[0]:g} {dur[1]}", f"{dur[0]:g} {dur[1]}(s)")

        p = req.pending
        if p and not (intents.asks_diagnosis or intents.asks_medicine) and not any(f.fact_key == p.fact_key for f in findings):
            yn = parse_yes_no(text)
            if p.answer_type == "yes_no" and yn is not None:
                add(p.fact_key, "positive" if yn else "negative", yn, ("yes" if yn else "no") + f" ({p.text_en})")
            elif p.answer_type == "duration" and (dur := duration_in(text)):
                add(p.fact_key, "symptom_detail", f"{dur[0]:g} {dur[1]}", f"{dur[0]:g} {dur[1]}(s)")
            elif p.answer_type == "scale_0_10" and (n := [x for x in numbers_in(text) if 0 <= x <= 10]):
                add(p.fact_key, "symptom_detail", int(n[0]), f"{int(n[0])}/10")
            elif p.answer_type == "free_text" and _words(text) and p.fact_key != "chief_complaint":
                kind = "concern" if p.fact_key == "concern" else ("negative" if yn is False else "background")
                add(p.fact_key, kind, False if yn is False else text, "no" if yn is False else english)
            elif not findings:
                add(p.fact_key, "symptom_detail", None, "", status="unclear")

        return TurnOutcome(
            result=TurnResult(utterance_en=english, findings=findings, intents=intents, next_action="ask",
                              next_question_id=None, reply_text=""),
            model=self.name,
        )

    async def recap(self, req: RecapRequest) -> str | None:
        return None  # the pipeline falls back to its template recap
