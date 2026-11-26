"""Intake Session and Consent (specs/001-qr-entry-consent/data-model.md)."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, Text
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


TERMINAL_STATUSES = {SessionStatus.DECLINED, SessionStatus.EXPIRED}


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
