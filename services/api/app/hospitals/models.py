import uuid

from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from app.common.languages import SUPPORTED_LANGUAGES
from app.common.mixins import IdMixin
from app.db import Base


class Hospital(IdMixin, Base):
    """data-model.md Hospital. Read-only for feature 001."""

    __tablename__ = "hospital"

    name: Mapped[str] = mapped_column(Text)
    public_slug: Mapped[str] = mapped_column(Text, unique=True)
    languages: Mapped[list[str]] = mapped_column(ARRAY(String), default=lambda: list(SUPPORTED_LANGUAGES))
    local_language: Mapped[str] = mapped_column(String(8), default="hi")


class Department(IdMixin, Base):
    __tablename__ = "department"

    hospital_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("hospital.id"))
    name: Mapped[str] = mapped_column(Text)
    starter_set_key: Mapped[str | None] = mapped_column(Text, nullable=True)
