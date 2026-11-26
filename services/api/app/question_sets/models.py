"""Question and translation rows of a doctor's question set (PREDOC_TECHNICAL_SPEC.md §8.2).
Feature 005 writes these when a doctor edits and publishes; feature 002 only reads them."""

import enum
import uuid
from typing import Any

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.common.mixins import IdMixin
from app.db import Base


class QuestionGroup(enum.StrEnum):
    OPENING = "opening"
    SYMPTOM_FOLLOWUP = "symptom_followup"
    # Pertinent positives/negatives asked when a symptom is present (FR-015), e.g. "sweating?"
    # for chest pain. These form the "urgent-symptom checks" band (FR-013).
    RELATED_SYMPTOM = "related_symptom"
    SAFETY = "safety"
    HISTORY = "history"
    CONCERN = "concern"


class AnswerType(enum.StrEnum):
    YES_NO = "yes_no"
    FREE_TEXT = "free_text"
    NUMBER = "number"
    DURATION = "duration"
    SCALE_0_10 = "scale_0_10"
    CHOICE = "choice"


class Question(IdMixin, Base):
    __tablename__ = "question"

    question_set_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("question_set.id", ondelete="CASCADE"))
    key: Mapped[str] = mapped_column(Text)
    group: Mapped[str] = mapped_column(String(24))
    symptom_keys: Mapped[list[str]] = mapped_column(ARRAY(Text), default=list)
    fact_key: Mapped[str] = mapped_column(Text)
    answer_type: Mapped[str] = mapped_column(String(16))
    choices: Mapped[Any | None] = mapped_column(JSONB, nullable=True)
    required: Mapped[bool] = mapped_column(Boolean, default=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    always_ask: Mapped[bool] = mapped_column(Boolean, default=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False)
    condition: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    priority: Mapped[int] = mapped_column(Integer, default=100)
    sort_order: Mapped[int] = mapped_column(Integer, default=100)


class QuestionTranslation(IdMixin, Base):
    __tablename__ = "question_translation"

    question_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("question.id", ondelete="CASCADE"))
    lang: Mapped[str] = mapped_column(String(8))
    text: Mapped[str] = mapped_column(Text)
    audio_s3_key: Mapped[str | None] = mapped_column(Text, nullable=True)
    edited_by_doctor: Mapped[bool] = mapped_column(Boolean, default=False)
