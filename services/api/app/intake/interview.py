"""The interview pipeline (T034, T036, T058, T059; PREDOC_TECHNICAL_SPEC.md §4.3).

One call per patient answer: store clip → STT → control phrases → planner → model → guardrails
→ merge findings → re-plan → persist (one transaction, research.md §10) → rules → TTS.
The planner decides what may be asked; the model only extracts, translates and phrases.
"""

import base64
import logging
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app import rules
from app.ai.guardrails import check_fidelity, reply_is_safe
from app.ai.schemas import FindingUpdate, Intents, TurnResult
from app.ai.turn import AllowedQuestion, ModelUnavailable, RecapRequest, TurnModel, TurnRequest, question_set_block
from app.common.languages import NATIVE_NAMES
from app.common.prompts import load_prompts
from app.common.timeutil import utcnow
from app.config import Settings
from app.intake.analytics import FunnelStage, record_funnel
from app.intake.findings import merge_findings
from app.intake.intents import control_intent
from app.intake.models import Finding, FindingStatus, InputMode, IntakeSession, SessionStatus, Speaker, Turn
from app.intake.planner import TIME_LIMIT_S, FindingView, Plan, PlannerInput, QInstance, plan, symptom_vocabulary
from app.intake.question_set import LoadedSet, load_question_set
from app.intake.unclear import LOW_STT_CONFIDENCE, tap_options, tap_to_update
from app.speech.audio import AudioError, normalise_16k_mono

log = logging.getLogger("predoc")
S = SessionStatus
ABANDON_AFTER = timedelta(minutes=30)
CORRECTION_ID = "correction"


@dataclass
class TurnInput:
    audio: bytes | None = None
    content_type: str = "audio/webm"
    tap_value: str | None = None
    question_id: str | None = None


@dataclass
class Ctx:
    qset: LoadedSet
    findings: list[Finding]
    plan: Plan
    elapsed_s: float


def _views(findings: list[Finding]) -> list[FindingView]:
    return [FindingView(f.fact_key, f.kind, f.value, f.status) for f in findings if f.superseded_by is None]


# Synthesised audio for repeated lines (default questions, fixed prompts) — §4.4 "cached audio".
_AUDIO_CACHE: dict[tuple[str, str], str] = {}
_AUDIO_CACHE_MAX = 2048


class Interview:
    def __init__(self, db: AsyncSession, settings: Settings, speech: Any, blobs: Any, model: TurnModel) -> None:
        self.db, self.settings, self.speech, self.blobs, self.model = db, settings, speech, blobs, model

    # ---- context ------------------------------------------------------------------------

    async def context(self, s: IntakeSession) -> Ctx:
        if s.question_set_id is None:
            raise HTTPException(409, {"error": "no_question_set"})
        qset = await load_question_set(self.db, s.question_set_id)
        findings = list((await self.db.execute(
            select(Finding).where(Finding.session_id == s.id).order_by(Finding.created_at)
        )).scalars())
        elapsed = (utcnow() - s.interview_started_at).total_seconds() if s.interview_started_at else 0.0
        p = plan(PlannerInput(qset=qset, findings=_views(findings), elapsed_s=elapsed,
                              age=s.patient_age, sex=s.patient_sex))
        return Ctx(qset, findings, p, elapsed)

    def lang(self, s: IntakeSession) -> str:
        return s.language or "en"

    async def audio_b64(self, text: str, lang: str) -> str | None:
        if not getattr(self.speech, "produces_audio", False) or not text:
            return None
        key = (lang, text)
        if key not in _AUDIO_CACHE:
            if len(_AUDIO_CACHE) >= _AUDIO_CACHE_MAX:
                _AUDIO_CACHE.pop(next(iter(_AUDIO_CACHE)))
            _AUDIO_CACHE[key] = base64.b64encode(await self.speech.synthesize(text, lang)).decode()
        return _AUDIO_CACHE[key]

    async def prompt(self, s: IntakeSession, q: QInstance | None, caption: str) -> dict[str, Any]:
        lang = self.lang(s)
        offer_tap = s.input_mode == InputMode.TAP or s.pending_attempts >= 2
        return {
            "caption": caption,
            "audio_base64": await self.audio_b64(caption, lang),
            "question_id": q.id if q else (CORRECTION_ID if s.correcting else None),
            "input": "voice_or_tap" if offer_tap else "voice",
            "tap_options": [o.__dict__ for o in tap_options(q, lang)] if offer_tap else None,
        }

    def _expire_if_idle(self, s: IntakeSession) -> None:
        if s.status == S.INTERVIEW and s.last_activity_at and utcnow() - s.last_activity_at > ABANDON_AFTER:
            s.status = S.ABANDONED

    # ---- start ---------------------------------------------------------------------------

    async def start(self, s: IntakeSession) -> dict[str, Any]:
        """DEMOGRAPHICS → INTERVIEW handoff (T036). Idempotent: re-issues the current prompt."""
        if s.status == S.DEMOGRAPHICS:
            if s.doctor_id is None or s.question_set_id is None:
                raise HTTPException(409, {"error": "no_doctor_selected"})
            now = utcnow()
            s.status, s.interview_started_at, s.last_activity_at = S.INTERVIEW, now, now
        elif s.status not in (S.INTERVIEW, S.RECAP, S.COMPLETE):
            raise HTTPException(409, {"error": "wrong_state", "status": s.status})
        view = await self.view(s)
        await self.db.commit()
        return view

    async def view(self, s: IntakeSession) -> dict[str, Any]:
        """What the patient app should show now (resume, FR-012/FR-019)."""
        self._expire_if_idle(s)
        if s.status == S.INTERVIEW:
            ctx = await self.context(s)
            lang = self.lang(s)
            if s.correcting:
                return {"status": s.status, "prompt": await self.prompt(s, None, load_prompts(lang)["what_change"]),
                        **self._clock(ctx)}
            q = (ctx.plan.find(s.pending_question_id) if s.pending_question_id else None) or ctx.plan.default
            if q is None:
                return await self.to_recap(s, ctx)
            s.pending_question_id = q.id
            return {"status": s.status, "prompt": await self.prompt(s, q, q.text(lang)), **self._clock(ctx)}
        if s.status == S.RECAP:
            return {"status": s.status, "recap": await self._last_recap(s)}
        if s.status == S.COMPLETE:
            return {"status": s.status, **await self._token_view(s)}
        return {"status": s.status}

    def _clock(self, ctx: Ctx) -> dict[str, Any]:
        return {"elapsed_seconds": int(ctx.elapsed_s), "time_limit_seconds": TIME_LIMIT_S}

    # ---- a turn --------------------------------------------------------------------------

    async def turn(self, s: IntakeSession, inp: TurnInput) -> dict[str, Any]:
        self._expire_if_idle(s)
        if s.status != S.INTERVIEW:
            raise HTTPException(409, {"error": "wrong_state", "status": s.status})
        t0 = time.perf_counter()
        lang = self.lang(s)
        prompts = load_prompts(lang)
        ctx = await self.context(s)
        pending = None if s.correcting else (ctx.plan.find(s.pending_question_id) if s.pending_question_id else ctx.plan.default)
        seq = (await self.db.execute(select(func.coalesce(func.max(Turn.seq), 0)).where(Turn.session_id == s.id))).scalar_one()
        patient_turn = Turn(id=uuid.uuid4(), session_id=s.id, seq=seq + 1, speaker=Speaker.PATIENT,
                            question_id=pending.id if pending else (CORRECTION_ID if s.correcting else None),
                            language=lang, delete_after=s.delete_after)
        stages: dict[str, float] = {}

        # 1. Input → text
        stt_low = False
        tap_update: dict | None = None
        if inp.tap_value is not None:
            last_prompt_offered_tap = s.input_mode == InputMode.TAP or s.pending_attempts >= 2
            if not last_prompt_offered_tap or pending is None or (inp.question_id and inp.question_id != pending.id):
                raise HTTPException(422, {"error": "tap_not_offered"})
            tap_update = tap_to_update(pending, inp.tap_value, lang)
            if tap_update is None:
                raise HTTPException(422, {"error": "invalid_tap_value"})
            patient_turn.input_method = InputMode.TAP
            label = next((o.label for o in tap_options(pending, lang) if o.value == inp.tap_value), inp.tap_value)
            patient_turn.text_original, patient_turn.text_en = label, tap_update["value_text_en"]
            text = label
        else:
            assert inp.audio is not None
            key = f"audio/{s.hospital_id}/{utcnow():%Y-%m-%d}/{s.id}/{seq + 1}.{'mp4' if 'mp4' in inp.content_type else 'webm'}"
            await self.blobs.put(key, inp.audio, inp.content_type)
            clip = inp.audio
            if getattr(self.speech, "needs_normalised_audio", False):
                try:
                    clip = await normalise_16k_mono(inp.audio)
                except AudioError:
                    clip = b""
            ts = time.perf_counter()
            transcript = await self.speech.transcribe(clip, lang_hint=lang) if clip else None
            stages["stt_ms"] = round((time.perf_counter() - ts) * 1000)
            text = transcript.text.strip() if transcript else ""
            conf = transcript.confidence if transcript else 0.0
            patient_turn.input_method, patient_turn.audio_s3_key, patient_turn.stt_confidence = InputMode.VOICE, key, conf
            patient_turn.text_original = text
            stt_low = not text or conf < LOW_STT_CONFIDENCE

        # 2. Control phrases, then the model
        result: TurnResult | None = None
        refused = False
        control = control_intent(text, lang) if tap_update is None and not stt_low else None
        if tap_update is not None:
            tap_finding = FindingUpdate(**tap_update, evidence_quote_en=patient_turn.text_en)
            result = TurnResult(utterance_en=patient_turn.text_en, findings=[tap_finding],
                                intents=Intents(dont_know=tap_update["status"] == "not_answered"), next_action="ask",
                                next_question_id=None, reply_text="")
        elif control == "repeat":
            result = TurnResult(utterance_en="(asked to repeat)", findings=[], intents=Intents(repeat=True),
                                next_action="ask", next_question_id=None, reply_text="")
        elif control == "dont_know" and pending is not None:
            result = TurnResult(utterance_en="I don't know", findings=[FindingUpdate(
                fact_key=pending.fact_key, kind="background", value=None, value_text_en="don't know",
                status="not_answered", evidence_quote_en="I don't know")], intents=Intents(dont_know=True),
                next_action="ask", next_question_id=None, reply_text="")
        elif not stt_low:
            req = await self._turn_request(s, ctx, pending, text)
            tm = time.perf_counter()
            try:
                outcome = await self.model.turn(req)
            except ModelUnavailable as exc:
                raise HTTPException(503, {"retry": True}) from exc
            stages["model_ms"] = round((time.perf_counter() - tm) * 1000)
            result, refused = outcome.result, outcome.refused

        if result is not None and patient_turn.input_method == InputMode.VOICE:
            patient_turn.text_en = result.utterance_en
            patient_turn.intents = result.intents.model_dump()
            fid = check_fidelity(text, result.utterance_en, lang)
            patient_turn.low_fidelity = not fid.ok and not result.utterance_en.startswith("[untranslated:")
        elif refused:
            patient_turn.text_en, patient_turn.low_fidelity = "", True
        self.db.add(patient_turn)
        await self.db.flush()

        # 3. Findings
        intents = result.intents if result else Intents()
        merged = merge_findings(ctx.findings, result.findings if result else [], session_id=s.id, turn_id=patient_turn.id,
                                pending_fact=pending.fact_key if pending else None, delete_after=s.delete_after)
        # Insert new rows before pointing old ones at them (self-referencing FK on superseded_by).
        links = [(old, old.superseded_by) for old in merged.superseded]
        for old, _ in links:
            old.superseded_by = None
        for f in merged.created:
            self.db.add(f)
        await self.db.flush()
        for old, new_id in links:
            old.superseded_by = new_id
        await self.db.flush()

        # 4. Unclear escalation (FR-008)
        clear = bool(merged.created or merged.reconfirmed) or intents.repeat or intents.asks_diagnosis or intents.asks_medicine
        prefix = ""
        if pending is not None and not clear and not s.correcting:
            s.pending_attempts += 1
            if s.pending_attempts >= 3:
                self.db.add(Finding(id=uuid.uuid4(), session_id=s.id, fact_key=pending.fact_key, kind="symptom_detail",
                                    value=None, value_text_en="", status=FindingStatus.UNCLEAR,
                                    source_turn_ids=[patient_turn.id], delete_after=s.delete_after))
                s.pending_attempts = 0
                await self.db.flush()
            else:
                prefix = prompts["unclear_retry"] + " "
        elif merged.answered_pending or (pending and pending.fact_key in {f.fact_key for f in merged.created}):
            s.pending_attempts = 0

        s.last_activity_at = utcnow()
        if s.correcting:  # a correction at recap goes straight back to the recap (data-model.md)
            s.correcting = False
            ctx2 = await self.context(s)
            return await self._finish(s, await self.to_recap(s, ctx2), patient_turn, intents, stages, t0)

        # 5. Re-plan and choose the reply (guardrails, §5.3)
        ctx2 = await self.context(s)
        if ctx2.plan.exhausted:
            return await self._finish(s, await self.to_recap(s, ctx2), patient_turn, intents, stages, t0)
        still_pending = ctx2.plan.find(pending.id) if pending else None
        default = ctx2.plan.default
        assert default is not None  # not exhausted
        if intents.asks_diagnosis or intents.asks_medicine:
            q = still_pending or default
            fixed = prompts["doctor_will_explain" if intents.asks_diagnosis else "ask_doctor_medicines"]
            caption, chosen = f"{fixed} {q.text(lang)}", q
        elif intents.repeat or prefix:
            chosen = still_pending or default
            caption = prefix + chosen.text(lang)
        else:
            chosen = default
            caption = chosen.text(lang)
            # Whitelist: the model's pick is used only if the planner still allows it; its wording only
            # if it passes the condition filter and script check. Otherwise the doctor's own wording.
            pick = result.next_question_id if result else None
            candidate = ctx2.plan.find(pick) if pick and pick in {q.id for q in ctx2.plan.allowed} else None
            if result is not None and candidate is not None:
                allowed_terms = " ".join(candidate.question.text.values()) + " " + text
                ok = reply_is_safe(result.reply_text, lang, allowed_terms)
                chosen, caption = candidate, result.reply_text if ok else candidate.text(lang)
        if chosen.id != s.pending_question_id:
            s.pending_attempts = 0
        s.pending_question_id = chosen.id
        await self._predoc_turn(s, chosen.id, caption, chosen.question.text.get("en", ""))
        flags = await rules.evaluate(s.id, ctx2.findings)
        tt = time.perf_counter()
        body = {"status": s.status, "prompt": await self.prompt(s, chosen, caption),
                "urgent_alert": intents.feels_very_unwell or any(f.type == "urgent" for f in flags), **self._clock(ctx2)}
        stages["tts_ms"] = round((time.perf_counter() - tt) * 1000)
        return await self._finish(s, body, patient_turn, intents, stages, t0)

    async def _finish(self, s: IntakeSession, body: dict[str, Any], turn: Turn, intents: Intents,
                      stages: dict[str, float], t0: float) -> dict[str, Any]:
        body.setdefault("urgent_alert", intents.feels_very_unwell)
        # Per-stage latency with no transcript text (SC-002, Article V; T040).
        stages["total_ms"] = round((time.perf_counter() - t0) * 1000)
        for name, ms in stages.items():
            log.info("turn_stage", extra={"fields": {"event": "turn_stage", "stage": name, "duration_ms": ms}})
        return body

    async def _turn_request(self, s: IntakeSession, ctx: Ctx, pending: QInstance | None, text: str) -> TurnRequest:
        lang = self.lang(s)
        recent = (await self.db.execute(
            select(Turn.speaker, Turn.text_en, Turn.text_original).where(Turn.session_id == s.id)
            .order_by(Turn.seq.desc()).limit(6)
        )).all()
        history = [(sp, en or orig) for sp, en, orig in reversed(recent)]

        def aq(q: QInstance) -> AllowedQuestion:
            return AllowedQuestion(q.id, q.fact_key, q.question.answer_type, q.question.text.get("en", ""), q.text(lang))

        return TurnRequest(
            lang=lang, lang_name=NATIVE_NAMES.get(lang, lang), speaker_role=s.speaker_role,
            caregiver_relation=s.caregiver_relation, patient_age=s.patient_age, patient_sex=s.patient_sex,
            question_set_block=question_set_block([(q.key, q.fact_key, q.text.get("en", "")) for q in ctx.qset.questions]),
            allowed=[aq(q) for q in ctx.plan.allowed],
            pending=aq(pending) if pending else (AllowedQuestion(CORRECTION_ID, "correction", "free_text",
                                                                  "What would you like to change in your answers?", "")
                                                 if s.correcting else None),
            findings=[{"fact_key": f.fact_key, "kind": f.kind, "value": f.value, "status": f.status}
                      for f in ctx.findings if f.superseded_by is None],
            history=history, utterance=text,
        )

    async def _predoc_turn(self, s: IntakeSession, qid: str | None, caption: str, text_en: str) -> None:
        seq = (await self.db.execute(select(func.coalesce(func.max(Turn.seq), 0)).where(Turn.session_id == s.id))).scalar_one()
        self.db.add(Turn(id=uuid.uuid4(), session_id=s.id, seq=seq + 1, speaker=Speaker.PREDOC, question_id=qid,
                         text_original=caption, text_en=text_en, language=self.lang(s), delete_after=s.delete_after))
        await self.db.flush()

    # ---- recap & token (US3) ------------------------------------------------------------

    async def to_recap(self, s: IntakeSession, ctx: Ctx) -> dict[str, Any]:
        """INTERVIEW → RECAP (T058): unreached questions become `not_asked`; recap in the session language."""
        covered = {f.fact_key for f in ctx.findings if f.superseded_by is None}
        for q in ctx.plan.not_reached:
            if q.fact_key not in covered:
                self.db.add(Finding(id=uuid.uuid4(), session_id=s.id, fact_key=q.fact_key, kind="background", value=None,
                                    value_text_en="", status=FindingStatus.NOT_ASKED, source_turn_ids=[],
                                    delete_after=s.delete_after))
        s.status, s.pending_question_id, s.pending_attempts = S.RECAP, None, 0
        caption = await self._recap_text(s, ctx)
        await self._predoc_turn(s, "recap", caption, "(recap)")
        return {"status": s.status, "recap": {"caption": caption, "audio_base64": await self.audio_b64(caption, self.lang(s))}}

    async def _recap_text(self, s: IntakeSession, ctx: Ctx) -> str:
        lang = self.lang(s)
        p = load_prompts(lang)
        active = [f for f in ctx.findings if f.superseded_by is None and f.status == FindingStatus.ANSWERED]
        facts_en = [f"{f.fact_key}: {f.value_text_en or f.value}" for f in active]
        said = " ".join([f.value_text_en for f in active] + [str(f.value) for f in active])
        try:
            text = await self.model.recap(RecapRequest(lang=lang, lang_name=NATIVE_NAMES.get(lang, lang),
                                                       speaker_role=s.speaker_role, facts_en=facts_en))
        except ModelUnavailable:
            text = None
        if text and reply_is_safe(text, lang, said):
            return f"{text} {p['recap_confirm']}"
        # Template fallback: symptom labels in the patient's language, other facts as recorded.
        vocab = symptom_vocabulary()
        items = []
        for f in active:
            sym = f.fact_key.removesuffix(".present")
            if f.fact_key.endswith(".present") and sym in vocab and f.kind == "positive":
                dur = next((g.value for g in active if g.fact_key == f"{sym}.duration"), None)
                items.append(p.get(f"sym_{sym}", vocab[sym]["label_en"]) + (f" ({dur})" if dur else ""))
        return f"{p['recap_intro']} {', '.join(items) or '—'}. {p['recap_confirm']}"

    async def _last_recap(self, s: IntakeSession) -> dict[str, Any]:
        caption = (await self.db.execute(
            select(Turn.text_original).where(Turn.session_id == s.id, Turn.question_id == "recap")
            .order_by(Turn.seq.desc()).limit(1)
        )).scalar_one_or_none() or ""
        return {"caption": caption, "audio_base64": await self.audio_b64(caption, self.lang(s))}

    async def confirm_recap(self, s: IntakeSession, confirmed: bool) -> dict[str, Any]:
        if s.status != S.RECAP:
            raise HTTPException(409, {"error": "wrong_state", "status": s.status})
        if not confirmed:
            s.status, s.correcting, s.last_activity_at = S.INTERVIEW, True, utcnow()
            caption = load_prompts(self.lang(s))["what_change"]
            await self._predoc_turn(s, CORRECTION_ID, caption, "What would you like to change?")
            return {"status": s.status, "prompt": await self.prompt(s, None, caption)}
        await self._allocate_token(s)
        record_funnel(FunnelStage.COMPLETE)
        return {"status": s.status, **await self._token_view(s)}

    async def _allocate_token(self, s: IntakeSession) -> None:
        """Next 3-digit token for this hospital and IST day (research.md §11); retry on a race."""
        from zoneinfo import ZoneInfo

        today = utcnow().astimezone(ZoneInfo(self.settings.local_timezone)).date()
        hospital_id = s.hospital_id
        for _ in range(10):
            last = (await self.db.execute(
                select(func.max(IntakeSession.token)).where(IntakeSession.hospital_id == hospital_id,
                                                            IntakeSession.token_date == today)
            )).scalar_one_or_none()
            nxt = f"{int(last or 0) + 1:03d}"
            try:
                async with self.db.begin_nested():
                    s.token, s.token_date, s.status, s.completed_at = nxt, today, S.COMPLETE, utcnow()
                    await self.db.flush()
                return
            except IntegrityError:
                # The savepoint rollback expired `s`; reload it before trying the next number.
                await self.db.refresh(s)
        raise HTTPException(503, {"retry": True})

    async def _token_view(self, s: IntakeSession) -> dict[str, Any]:
        caption = load_prompts(self.lang(s))["token_readout"].format(token=s.token)
        return {"token": s.token, "token_caption": caption, "token_audio_base64": await self.audio_b64(caption, self.lang(s))}
