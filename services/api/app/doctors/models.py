"""Doctor read model (data-model.md Doctor) and the minimal question_set table needed to
derive `has_published_set`. Feature 005 owns and extends both tables (credentials, drafts,
questions); feature 001 only reads them."""

import enum
import uuid
from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, exists, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, column_property, mapped_column

from app.common.mixins import IdMixin
from app.db import Base


class QuestionSetStatus(enum.StrEnum):
    DRAFT = "draft"
    PUBLISHED = "published"
    SUPERSEDED = "superseded"


class QuestionSet(IdMixin, Base):
    __tablename__ = "question_set"

    doctor_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("doctor.id"))
    status: Mapped[str] = mapped_column(String(16), default=QuestionSetStatus.DRAFT)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    copied_from: Mapped[str | None] = mapped_column(Text, nullable=True)
    history_relevance: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)


class Doctor(IdMixin, Base):
    __tablename__ = "doctor"

    doctor_code: Mapped[str] = mapped_column(Text, unique=True)
    hospital_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("hospital.id"))
    department_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("department.id"))
    full_name: Mapped[str] = mapped_column(Text)
    room_no: Mapped[str | None] = mapped_column(Text, nullable=True)
    visible_in_list: Mapped[bool] = mapped_column(Boolean, default=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)

    if TYPE_CHECKING:
        has_published_set: Mapped[bool]  # column_property assigned below the class


# Derived (FR-016): true once the doctor has a published question set.
Doctor.has_published_set = column_property(  # type: ignore[misc]
    exists(
        select(QuestionSet.id)
        .where(QuestionSet.doctor_id == Doctor.id)
        .where(QuestionSet.status == QuestionSetStatus.PUBLISHED)
    )
)
