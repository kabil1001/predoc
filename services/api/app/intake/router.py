"""Patient API — session lifecycle through demographics (contracts/patient-api.md)."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from pydantic import BaseModel, Field, ValidationError, model_validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.languages import SUPPORTED_LANGUAGES, is_supported
from app.common.prompts import consent_text_version
from app.common.timeutil import utcnow
from app.db import get_db
from app.doctors.models import Doctor
from app.hospitals.router import hospital_by_slug
from app.intake import parsing
from app.intake.analytics import FunnelStage, record_funnel
from app.intake.auth import get_authorized_session, new_session_token
from app.intake.defaults import session_timestamps
from app.intake.models import Consent, ConsentMethod, IntakeSession, SessionStatus, SpeakerRole
from app.intake.state import CONSENTED, PRE_CONSENT, next_prompt, require
from app.speech.provider import SpeechProvider

S = SessionStatus
router = APIRouter(prefix="/api/p", tags=["patient"])
AuthorizedSession = Annotated[IntakeSession, Depends(get_authorized_session)]
Db = Annotated[AsyncSession, Depends(get_db)]


def speech(request: Request) -> SpeechProvider:
    return request.app.state.speech


async def read_audio(audio: UploadFile, max_bytes: int = 2_000_000) -> bytes:
    data = await audio.read()
    if len(data) > max_bytes:  # ~30 s of Opus is far below this (§6.3)
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "audio clip too large")
    return data


# ---- sessions -----------------------------------------------------------------------------

class CreateSessionIn(BaseModel):
    hospital_slug: str


class CreateSessionOut(BaseModel):
    session_id: uuid.UUID
    session_token: str
    status: str


@router.post("/sessions", status_code=201, response_model=CreateSessionOut)
async def create_session(body: CreateSessionIn, request: Request, db: Db) -> CreateSessionOut:
    """Every scan creates a new, independent session (FR-001, FR-010)."""
    hospital = await hospital_by_slug(db, body.hospital_slug)
    token, token_hash = new_session_token()
    settings = request.app.state.settings
    session = IntakeSession(
        id=uuid.uuid4(),
        hospital_id=hospital.id,
        session_secret_hash=token_hash,
        status=S.STARTED,
        **session_timestamps(utcnow(), settings.local_timezone, settings.retention_days),
    )
    db.add(session)
    await db.commit()
    record_funnel(FunnelStage.STARTED)
    return CreateSessionOut(session_id=session.id, session_token=token, status=session.status)


class DoctorBrief(BaseModel):
    full_name: str
    department: str
    room_no: str | None


class SessionOut(BaseModel):
    status: str
    language: str | None
    next_prompt_id: str
    speaker_role: str | None
    caregiver_relation: str | None
    doctor: DoctorBrief | None = None
    # Feature 002: present from INTERVIEW onward (resume, FR-012; token on reopen, FR-019).
    prompt: dict | None = None
    recap: dict | None = None
    elapsed_seconds: int | None = None
    time_limit_seconds: int | None = None
    token: str | None = None
    token_caption: str | None = None
    token_audio_base64: str | None = None


async def doctor_brief(db: AsyncSession, doctor_id: uuid.UUID | None) -> DoctorBrief | None:
    from app.hospitals.models import Department

    if doctor_id is None:
        return None
    doctor = await db.get(Doctor, doctor_id)
    if doctor is None:
        return None
    dept = await db.get(Department, doctor.department_id)
    return DoctorBrief(full_name=doctor.full_name, department=dept.name if dept else "", room_no=doctor.room_no)


@router.get("/sessions/{session_id}", response_model=SessionOut)
async def get_session(session: AuthorizedSession, request: Request, db: Db) -> SessionOut:
    """Resume: current state and the next fixed prompt to play (FR-009; 410 once expired).
    From INTERVIEW on, also the pending prompt, recap or token (feature 002)."""
    extra: dict = {}
    if session.status in (S.INTERVIEW, S.RECAP, S.COMPLETE, S.ABANDONED):
        from app.intake.interview_router import interview

        extra = await interview(request, db).view(session)
        extra.pop("status", None)
        await db.commit()
    return SessionOut(
        status=session.status,
        language=session.language,
        next_prompt_id=next_prompt(session),
        speaker_role=session.speaker_role,
        caregiver_relation=session.caregiver_relation,
        doctor=await doctor_brief(db, session.doctor_id),
        **extra,
    )


# ---- language -----------------------------------------------------------------------------

class LanguageOut(BaseModel):
    language: str | None
    confidence: float
    needs_confirmation: bool
    candidates: list[str] | None


@router.post("/sessions/{session_id}/language", response_model=LanguageOut)
async def set_language(
    session: AuthorizedSession,
    request: Request,
    db: Db,
    audio: UploadFile | None = File(default=None),
) -> LanguageOut:
    """Set the language by tile tap (`{lang}`) or detect it from a spoken clip (FR-002).

    The tile picker works at any time, so this is allowed in every non-terminal state. A
    detection clip is transcribed and discarded: nothing is stored before consent (Article IV).
    """
    require(session, PRE_CONSENT | CONSENTED, "language")
    if audio is not None:
        transcript = await speech(request).transcribe(await read_audio(audio), lang_hint=None)
        ranked = [c for c in transcript.lang_candidates if is_supported(c[0])]
        threshold = request.app.state.settings.language_confidence_threshold
        if transcript.detected_lang and is_supported(transcript.detected_lang) and transcript.confidence >= threshold:
            lang, confidence = transcript.detected_lang, transcript.confidence
        else:
            top_two = [lng for lng, _ in sorted(ranked, key=lambda c: -c[1])[:2]]
            return LanguageOut(language=None, confidence=transcript.confidence, needs_confirmation=True,
                               candidates=top_two or ["hi", "en"])
    else:
        try:
            body = await request.json()
        except Exception as exc:
            raise HTTPException(422, "send {lang} or an audio clip") from exc
        lang, confidence = body.get("lang"), 1.0
        if not isinstance(lang, str) or not is_supported(lang):
            raise HTTPException(422, {"error": "unsupported_language", "supported": list(SUPPORTED_LANGUAGES)})
    session.language = lang
    if session.status == S.STARTED:
        session.status = S.LANGUAGE
    await db.commit()
    return LanguageOut(language=lang, confidence=confidence, needs_confirmation=False, candidates=None)


# ---- speaker role -------------------------------------------------------------------------

class SpeakerIn(BaseModel):
    role: SpeakerRole
    relation: Literal["son", "daughter", "mother", "father", "husband", "wife", "other"] | None = None
    # The patient can't answer for themselves (minor, or can't understand/speak) and no
    # caregiver is present: FR-007's dead-end.
    no_caregiver: bool = False

    @model_validator(mode="after")
    def _relation_only_for_caregiver(self) -> "SpeakerIn":
        if self.role == SpeakerRole.PATIENT:
            self.relation = None
        elif self.relation is None:
            self.relation = "other"
        return self


class SpeakerOut(BaseModel):
    role: str | None
    relation: str | None
    status: str
    next_prompt_id: str


@router.post("/sessions/{session_id}/speaker", response_model=SpeakerOut)
async def set_speaker(
    session: AuthorizedSession,
    request: Request,
    db: Db,
    audio: UploadFile | None = File(default=None),
) -> SpeakerOut:
    """Patient or caregiver, asked before consent (FR-006, FR-007)."""
    require(session, {S.LANGUAGE, S.SPEAKER_ROLE}, "speaker")
    if audio is not None:
        transcript = await speech(request).transcribe(await read_audio(audio), lang_hint=session.language)
        parsed = parsing.parse_speaker(transcript.text)
        if parsed is None:
            raise HTTPException(422, {"error": "unclear", "needs_tap": True})
        body = SpeakerIn(role=SpeakerRole(parsed[0]), relation=parsed[1])  # type: ignore[arg-type]
    else:
        try:
            body = SpeakerIn.model_validate(await request.json())
        except ValidationError as exc:
            raise HTTPException(422, exc.errors(include_url=False, include_context=False)) from exc

    if body.no_caregiver:
        # Nothing about the patient is collected; they see the doctor as usual (FR-007, SC-003).
        session.status = S.DECLINED
        await db.commit()
        record_funnel(FunnelStage.NO_CAREGIVER)
        return SpeakerOut(role=None, relation=None, status=session.status, next_prompt_id="see_doctor_as_usual")

    session.speaker_role = body.role
    session.caregiver_relation = body.relation
    session.status = S.SPEAKER_ROLE
    await db.commit()
    return SpeakerOut(role=body.role, relation=body.relation, status=session.status, next_prompt_id="consent")


# ---- consent ------------------------------------------------------------------------------

class ConsentOut(BaseModel):
    status: str
    next_prompt_id: str


@router.post("/sessions/{session_id}/consent", response_model=ConsentOut)
async def give_consent(
    session: AuthorizedSession,
    request: Request,
    db: Db,
    given: Annotated[bool, Form()],
    method: Annotated[ConsentMethod, Form()],
    audio: UploadFile | None = File(default=None),
) -> ConsentOut:
    """Record consent or decline (FR-003–FR-005, Article IV).

    A voice clip is stored only when consent was *given* by voice; a decline stores nothing
    but the decline record itself.
    """
    require(session, {S.SPEAKER_ROLE}, "consent")
    lang = session.language or "en"
    consent = Consent(
        id=uuid.uuid4(), session_id=session.id, consent_text_version=consent_text_version(lang),
        language=lang, method=method, given=given,
    )
    if given and method == ConsentMethod.VOICE and audio is not None:
        clip = await read_audio(audio)
        key = f"audio/{session.hospital_id}/{utcnow():%Y-%m-%d}/{session.id}/consent.webm"
        await request.app.state.blobs.put(key, clip, audio.content_type or "audio/webm")
        consent.audio_s3_key = key
    db.add(consent)
    session.status = S.CONSENT if given else S.DECLINED
    await db.commit()
    record_funnel(FunnelStage.CONSENTED if given else FunnelStage.DECLINED)
    return ConsentOut(status=session.status, next_prompt_id="doctor_question" if given else "see_doctor_as_usual")


# ---- doctor confirmation -----------------------------------------------------------------

class ConfirmDoctorIn(BaseModel):
    doctor_id: uuid.UUID


class ConfirmDoctorOut(BaseModel):
    status: str
    doctor: DoctorBrief
    next_prompt_id: str


@router.post("/sessions/{session_id}/doctor", response_model=ConfirmDoctorOut)
async def confirm_doctor(body: ConfirmDoctorIn, session: AuthorizedSession, db: Db) -> ConfirmDoctorOut:
    """Lock the session to the doctor and their *currently* published question set (FR-014,
    FR-015). Republishing later never changes an in-progress session's set (§8.2).
    The patient may change their mind until demographics are given."""
    from sqlalchemy import select

    from app.doctors.models import QuestionSet, QuestionSetStatus
    from app.doctors.router import eligible_doctors

    require(session, {S.CONSENT, S.DOCTOR_SELECT}, "doctor_confirm")
    row = (await db.execute(eligible_doctors(session.hospital_id).where(Doctor.id == body.doctor_id))).first()
    if row is None:
        raise HTTPException(status.HTTP_409_CONFLICT, {"error": "doctor_not_eligible", "next_prompt_id": "doctor_question"})
    doctor, dept_name = row
    published = (await db.execute(
        select(QuestionSet.id).where(QuestionSet.doctor_id == doctor.id, QuestionSet.status == QuestionSetStatus.PUBLISHED)
    )).scalar_one()
    session.doctor_id = doctor.id
    session.question_set_id = published
    session.status = S.DOCTOR_SELECT
    await db.commit()
    record_funnel(FunnelStage.DOCTOR_SELECT)
    return ConfirmDoctorOut(
        status=session.status,
        doctor=DoctorBrief(full_name=doctor.full_name, department=dept_name, room_no=doctor.room_no),
        next_prompt_id="name_question",
    )


# ---- demographics -------------------------------------------------------------------------

class DemographicsIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    age: float = Field(ge=0, lt=130, description="Years; fractional for infants (5 months = 0.42)")
    sex: Literal["male", "female", "other"]


class DemographicsOut(BaseModel):
    status: str
    next_prompt_id: str


@router.post("/sessions/{session_id}/demographics", response_model=DemographicsOut)
async def set_demographics(body: DemographicsIn, session: AuthorizedSession, db: Db) -> DemographicsOut:
    """Name, age, sex (FR-008). A patient under 18 answering for themselves can't continue
    without a guardian (FR-007): the session ends and nothing they said is stored."""
    require(session, {S.CONSENT, S.DOCTOR_SELECT}, "demographics")
    if session.speaker_role == SpeakerRole.PATIENT and body.age < 18:
        # Unlink the doctor too, so a stopped intake never reaches their list.
        session.status = S.DECLINED
        session.doctor_id = None
        session.question_set_id = None
        await db.commit()
        record_funnel(FunnelStage.NEEDS_GUARDIAN)
        return DemographicsOut(status=session.status, next_prompt_id="needs_guardian")
    session.patient_name = body.name.strip()
    session.patient_age = body.age
    session.patient_sex = body.sex
    session.status = S.DEMOGRAPHICS
    await db.commit()
    record_funnel(FunnelStage.DEMOGRAPHICS)
    return DemographicsOut(status=session.status, next_prompt_id="ready_for_interview")


class ParsedField(BaseModel):
    field: Literal["name", "age", "sex"]
    value: str | float | None
    transcript: str


@router.post("/sessions/{session_id}/demographics/parse", response_model=ParsedField)
async def parse_demographic(
    session: AuthorizedSession,
    request: Request,
    field: Annotated[Literal["name", "age", "sex"], Form()],
    audio: Annotated[UploadFile, File()],
) -> ParsedField:
    """Turn one spoken answer into a value for read-back ("Ramesh Kumar, 52 — correct?").
    Nothing is saved here; the confirmed values are sent to POST /demographics."""
    require(session, {S.CONSENT, S.DOCTOR_SELECT}, "demographics")
    transcript = await speech(request).transcribe(await read_audio(audio), lang_hint=session.language)
    parser = {"name": parsing.parse_name, "age": parsing.parse_age, "sex": parsing.parse_sex}[field]
    return ParsedField(field=field, value=parser(transcript.text), transcript=transcript.text)
