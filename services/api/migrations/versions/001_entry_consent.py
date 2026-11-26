"""Feature 001: hospital, department, doctor (read subset), question_set (minimal),
intake_session, consent.

Revision ID: 001_entry_consent
Revises:
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "001_entry_consent"
down_revision = None
branch_labels = None
depends_on = None

ALL_LANGS = "{en,hi,bn,mr,te,ta,gu,kn,ml,pa,od}"


def _base() -> list[sa.Column]:
    return [
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "hospital",
        *_base(),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("public_slug", sa.Text, nullable=False, unique=True),
        sa.Column("languages", pg.ARRAY(sa.String), nullable=False, server_default=ALL_LANGS),
        sa.Column("local_language", sa.String(8), nullable=False, server_default="hi"),
    )
    op.create_table(
        "department",
        *_base(),
        sa.Column("hospital_id", pg.UUID(as_uuid=True), sa.ForeignKey("hospital.id"), nullable=False),
        sa.Column("name", sa.Text, nullable=False),
        sa.Column("starter_set_key", sa.Text),
    )
    op.create_table(
        "doctor",
        *_base(),
        sa.Column("doctor_code", sa.Text, nullable=False, unique=True),
        sa.Column("hospital_id", pg.UUID(as_uuid=True), sa.ForeignKey("hospital.id"), nullable=False),
        sa.Column("department_id", pg.UUID(as_uuid=True), sa.ForeignKey("department.id"), nullable=False),
        sa.Column("full_name", sa.Text, nullable=False),
        sa.Column("room_no", sa.Text),
        sa.Column("visible_in_list", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.create_table(
        "question_set",
        *_base(),
        sa.Column("doctor_id", pg.UUID(as_uuid=True), sa.ForeignKey("doctor.id"), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="draft"),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("copied_from", sa.Text),
        sa.CheckConstraint("status in ('draft','published','superseded')", name="question_set_status"),
    )
    # At most one draft and one published set per doctor (§8.2).
    op.create_index(
        "uq_question_set_published", "question_set", ["doctor_id"], unique=True,
        postgresql_where=sa.text("status = 'published'"),
    )
    op.create_index(
        "uq_question_set_draft", "question_set", ["doctor_id"], unique=True,
        postgresql_where=sa.text("status = 'draft'"),
    )
    op.create_table(
        "intake_session",
        *_base(),
        sa.Column("hospital_id", pg.UUID(as_uuid=True), sa.ForeignKey("hospital.id"), nullable=False),
        sa.Column("doctor_id", pg.UUID(as_uuid=True), sa.ForeignKey("doctor.id")),
        sa.Column("question_set_id", pg.UUID(as_uuid=True), sa.ForeignKey("question_set.id")),
        sa.Column("session_secret_hash", sa.Text, nullable=False),
        sa.Column("language", sa.String(8)),
        sa.Column("status", sa.String(24), nullable=False, server_default="STARTED"),
        sa.Column("speaker_role", sa.String(16)),
        sa.Column("caregiver_relation", sa.Text),
        sa.Column("patient_name", sa.Text),
        sa.Column("patient_age", sa.Numeric(5, 2)),
        sa.Column("patient_sex", sa.String(8)),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("delete_after", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("speaker_role is null or speaker_role in ('patient','caregiver')", name="speaker_role"),
        sa.CheckConstraint(
            "caregiver_relation is null or speaker_role = 'caregiver'", name="relation_only_for_caregiver"
        ),
        sa.CheckConstraint("patient_sex is null or patient_sex in ('male','female','other')", name="patient_sex"),
        sa.CheckConstraint("patient_age is null or (patient_age >= 0 and patient_age < 130)", name="patient_age"),
    )
    op.create_index("ix_intake_session_delete_after", "intake_session", ["delete_after"])
    op.create_index("ix_intake_session_doctor_created", "intake_session", ["doctor_id", sa.text("created_at desc")])
    op.create_table(
        "consent",
        *_base(),
        sa.Column(
            "session_id", pg.UUID(as_uuid=True),
            sa.ForeignKey("intake_session.id", ondelete="CASCADE"), nullable=False, unique=True,
        ),
        sa.Column("consent_text_version", sa.Text, nullable=False),
        sa.Column("language", sa.String(8), nullable=False),
        sa.Column("method", sa.String(8), nullable=False),
        sa.Column("given", sa.Boolean, nullable=False),
        sa.Column("audio_s3_key", sa.Text),
        sa.CheckConstraint("method in ('voice','tap')", name="consent_method"),
        # Audio is only ever kept for a voice consent that was given (FR-005, research.md §4).
        sa.CheckConstraint("audio_s3_key is null or (given and method = 'voice')", name="consent_audio_only_if_given"),
    )


def downgrade() -> None:
    op.drop_table("consent")
    op.drop_table("intake_session")
    op.drop_table("question_set")
    op.drop_table("doctor")
    op.drop_table("department")
    op.drop_table("hospital")
