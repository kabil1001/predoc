"""Intake Session and Consent (specs/001-qr-entry-consent/data-model.md)."""

import enum
import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, Numeric, SmallInteger, String, Text, func
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.common.mixins import IdMixin
from app.db import Base


class SessionStatus(enum.StrEnum):
    # Each value names the last step the patient completed (data-model.md state transitions).
    STARTED = "STARTED"
    LANGUAGE = "LANGUAGE"
    SPEAKER_ROLE = "SPEAKER_ROLE"
    CONSENT = "CONSENT"
    DOCTOR_SELECT = "DOCTOR_SELECT"
    DEMOGRAPHICS = "DEMOGRAPHICS"
    DECLINED = "DECLINED"
    EXPIRED = "EXPIRED"
    # Feature 002 (specs/002-voice-intake/data-model.md)
    INTERVIEW = "INTERVIEW"
    RECAP = "RECAP"
    COMPLETE = "COMPLETE"
    ABANDONED = "ABANDONED"


TERMINAL_STATUSES = {SessionStatus.DECLINED, SessionStatus.EXPIRED, SessionStatus.ABANDONED}


class InputMode(enum.StrEnum):
    VOICE = "voice"
    TAP = "tap"


class Speaker(enum.StrEnum):
    PATIENT = "patient"
    PREDOC = "predoc"


class FindingKind(enum.StrEnum):
    SYMPTOM_DETAIL = "symptom_detail"
    POSITIVE = "positive"
    NEGATIVE = "negative"
    BACKGROUND = "background"
    CONCERN = "concern"


class FindingStatus(enum.StrEnum):
    ANSWERED = "answered"
    UNCLEAR = "unclear"
    NOT_ANSWERED = "not_answered"
    NOT_ASKED = "not_asked"


class SpeakerRole(enum.StrEnum):
    PATIENT = "patient"
    CAREGIVER = "caregiver"


class Sex(enum.StrEnum):
    MALE = "male"
    FEMALE = "female"
    OTHER = "other"


class ConsentMethod(enum.StrEnum):
    VOICE = "voice"
    TAP = "tap"


class IntakeSession(IdMixin, Base):
    __tablename__ = "intake_session"

    hospital_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("hospital.id"))
    doctor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("doctor.id"), nullable=True)
    # Locked at DOCTOR_SELECT to the doctor's published set at that moment (FR-015; contract
    # POST /sessions/{id}/doctor). Feature 002 reads it; republishing never changes it.
    question_set_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("question_set.id"), nullable=True)
    session_secret_hash: Mapped[str] = mapped_column(Text)
    language: Mapped[str | None] = mapped_column(String(8), nullable=True)
    status: Mapped[str] = mapped_column(String(24), default=SessionStatus.STARTED)
    speaker_role: Mapped[str | None] = mapped_column(String(16), nullable=True)
    caregiver_relation: Mapped[str | None] = mapped_column(Text, nullable=True)
    patient_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Years; fractional for infants (e.g. 0.42 = 5 months), per data-model.md.
    patient_age: Mapped[float | None] = mapped_column(Numeric(5, 2, asdecimal=False), nullable=True)
    patient_sex: Mapped[str | None] = mapped_column(String(8), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    delete_after: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    # ---- feature 002: interview (specs/002-voice-intake/data-model.md, Intake Session) ----
    token: Mapped[str | None] = mapped_column(String(3), nullable=True)
    token_date: Mapped[date | None] = mapped_column(Date, nullable=True)  # IST day the token belongs to
    interview_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pending_question_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    pending_attempts: Mapped[int] = mapped_column(SmallInteger, default=0)
    input_mode: Mapped[str] = mapped_column(String(8), default=InputMode.VOICE)
    # True while a correction requested at RECAP is being answered (RECAP → INTERVIEW → RECAP).
    correcting: Mapped[bool] = mapped_column(Boolean, default=False)


class Turn(IdMixin, Base):
    """data-model.md Turn: one patient answer or one PreDoc prompt."""

    __tablename__ = "turn"

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("intake_session.id", ondelete="CASCADE"))
    seq: Mapped[int] = mapped_column(Integer)
    speaker: Mapped[str] = mapped_column(String(8))
    question_id: Mapped[str | None] = mapped_column(Text, nullable=True)
    input_method: Mapped[str | None] = mapped_column(String(8), nullable=True)
    text_original: Mapped[str] = mapped_column(Text, default="")
    text_en: Mapped[str] = mapped_column(Text, default="")
    language: Mapped[str] = mapped_column(String(8))
    audio_s3_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    stt_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    low_fidelity: Mapped[bool] = mapped_column(Boolean, default=False)
    intents: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    delete_after: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Finding(IdMixin, Base):
    """data-model.md Finding: a structured fact, linked to the turns it came from."""

    __tablename__ = "finding"

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("intake_session.id", ondelete="CASCADE"))
    fact_key: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(16))
    value: Mapped[Any] = mapped_column(JSONB, nullable=True)
    value_text_en: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(16))
    source_turn_ids: Mapped[list[uuid.UUID]] = mapped_column(ARRAY(UUID(as_uuid=True)), default=list)
    superseded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("finding.id"), nullable=True)
    delete_after: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class IdempotencyRecord(Base):
    """Stored response for a (session, Idempotency-Key) so a retried turn is never double-counted."""

    __tablename__ = "idempotency_record"

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("intake_session.id", ondelete="CASCADE"), primary_key=True)
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    status_code: Mapped[int] = mapped_column(Integer)
    response: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Consent(IdMixin, Base):
    __tablename__ = "consent"

    session_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("intake_session.id", ondelete="CASCADE"), unique=True
    )
    consent_text_version: Mapped[str] = mapped_column(Text)
    language: Mapped[str] = mapped_column(String(8))
    method: Mapped[str] = mapped_column(String(8))
    given: Mapped[bool] = mapped_column(Boolean)
    audio_s3_key: Mapped[str | None] = mapped_column(Text, nullable=True)
