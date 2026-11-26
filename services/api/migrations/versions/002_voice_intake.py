"""Feature 002: question + question_translation (read by the planner; owned by feature 005),
turn, finding, idempotency_record, and interview columns on intake_session.

Revision ID: 002_voice_intake
Revises: 001_entry_consent
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "002_voice_intake"
down_revision = "001_entry_consent"
branch_labels = None
depends_on = None


def _base() -> list[sa.Column]:
    return [
        sa.Column("id", pg.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def upgrade() -> None:
    # Stand-in for feature 003's rules: history fact key -> symptoms whose rules read it (FR-016).
    op.add_column("question_set", sa.Column("history_relevance", pg.JSONB, nullable=False, server_default="{}"))

    op.create_table(
        "question",
        *_base(),
        sa.Column("question_set_id", pg.UUID(as_uuid=True), sa.ForeignKey("question_set.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.Text, nullable=False),  # stable id within the set, e.g. "q02"
        sa.Column("group", sa.String(24), nullable=False),
        # Symptoms this question applies to; ["*"] = a template asked once per reported symptom.
        sa.Column("symptom_keys", pg.ARRAY(sa.Text), nullable=False, server_default="{}"),
        sa.Column("fact_key", sa.Text, nullable=False),  # may contain "{symptom}" for templates
        sa.Column("answer_type", sa.String(16), nullable=False),
        sa.Column("choices", pg.JSONB),
        sa.Column("required", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("always_ask", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("locked", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("condition", pg.JSONB),
        sa.Column("priority", sa.Integer, nullable=False, server_default="100"),
        sa.Column("sort_order", sa.Integer, nullable=False, server_default="100"),
        sa.UniqueConstraint("question_set_id", "key"),
        sa.CheckConstraint(
            "\"group\" in ('opening','symptom_followup','related_symptom','safety','history','concern')", name="question_group"
        ),
        sa.CheckConstraint(
            "answer_type in ('yes_no','free_text','number','duration','scale_0_10','choice')", name="question_answer_type"
        ),
    )
    op.create_table(
        "question_translation",
        *_base(),
        sa.Column("question_id", pg.UUID(as_uuid=True), sa.ForeignKey("question.id", ondelete="CASCADE"), nullable=False),
        sa.Column("lang", sa.String(8), nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("audio_s3_key", sa.Text),
        sa.Column("edited_by_doctor", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.UniqueConstraint("question_id", "lang"),
    )

    op.add_column("intake_session", sa.Column("token", sa.String(3)))
    op.add_column("intake_session", sa.Column("token_date", sa.Date))
    op.add_column("intake_session", sa.Column("interview_started_at", sa.DateTime(timezone=True)))
    op.add_column("intake_session", sa.Column("completed_at", sa.DateTime(timezone=True)))
    op.add_column("intake_session", sa.Column("last_activity_at", sa.DateTime(timezone=True)))
    op.add_column("intake_session", sa.Column("pending_question_id", sa.Text))
    op.add_column("intake_session", sa.Column("pending_attempts", sa.SmallInteger, nullable=False, server_default="0"))
    op.add_column("intake_session", sa.Column("input_mode", sa.String(8), nullable=False, server_default="voice"))
    op.add_column("intake_session", sa.Column("correcting", sa.Boolean, nullable=False, server_default=sa.false()))
    op.create_check_constraint("pending_attempts_range", "intake_session", "pending_attempts between 0 and 2")
    op.create_check_constraint("input_mode", "intake_session", "input_mode in ('voice','tap')")
    op.create_check_constraint(
        "token_only_when_complete", "intake_session", "(token is null) = (status <> 'COMPLETE')"
    )
    op.create_index("uq_token_per_hospital_day", "intake_session", ["hospital_id", "token_date", "token"], unique=True,
                    postgresql_where=sa.text("token is not null"))
    op.create_index("ix_intake_session_activity", "intake_session", ["status", "last_activity_at"])

    op.create_table(
        "turn",
        *_base(),
        sa.Column("session_id", pg.UUID(as_uuid=True), sa.ForeignKey("intake_session.id", ondelete="CASCADE"), nullable=False),
        sa.Column("seq", sa.Integer, nullable=False),
        sa.Column("speaker", sa.String(8), nullable=False),
        sa.Column("question_id", sa.Text),  # question instance id, e.g. "q02:fever"
        sa.Column("input_method", sa.String(8)),
        sa.Column("text_original", sa.Text, nullable=False, server_default=""),
        sa.Column("text_en", sa.Text, nullable=False, server_default=""),
        sa.Column("language", sa.String(8), nullable=False),
        sa.Column("audio_s3_key", sa.Text),
        sa.Column("stt_confidence", sa.Float),
        sa.Column("low_fidelity", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("intents", pg.JSONB, nullable=False, server_default="{}"),
        sa.Column("delete_after", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("session_id", "seq"),
        sa.CheckConstraint("speaker in ('patient','predoc')", name="turn_speaker"),
        sa.CheckConstraint(
            "speaker = 'predoc' or input_method = 'tap' or input_method is null or "
            "(audio_s3_key is not null and stt_confidence is not null)", name="voice_turn_has_audio"
        ),
        sa.CheckConstraint(
            "input_method is distinct from 'tap' or (audio_s3_key is null and stt_confidence is null)",
            name="tap_turn_has_no_audio",
        ),
    )
    op.create_table(
        "finding",
        *_base(),
        sa.Column("session_id", pg.UUID(as_uuid=True), sa.ForeignKey("intake_session.id", ondelete="CASCADE"), nullable=False),
        sa.Column("fact_key", sa.Text, nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("value", pg.JSONB),
        sa.Column("value_text_en", sa.Text, nullable=False, server_default=""),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("source_turn_ids", pg.ARRAY(pg.UUID(as_uuid=True)), nullable=False, server_default="{}"),
        sa.Column("superseded_by", pg.UUID(as_uuid=True), sa.ForeignKey("finding.id")),
        sa.Column("delete_after", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind in ('symptom_detail','positive','negative','background','concern')", name="finding_kind"),
        sa.CheckConstraint("status in ('answered','unclear','not_answered','not_asked')", name="finding_status"),
    )
    op.create_index("ix_finding_session_fact", "finding", ["session_id", "fact_key"])
    op.create_table(
        "idempotency_record",
        sa.Column("session_id", pg.UUID(as_uuid=True), sa.ForeignKey("intake_session.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("key", sa.Text, primary_key=True),
        sa.Column("status_code", sa.Integer, nullable=False),
        sa.Column("response", pg.JSONB, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("idempotency_record")
    op.drop_table("finding")
    op.drop_table("turn")
    op.drop_index("ix_intake_session_activity", "intake_session")
    op.drop_index("uq_token_per_hospital_day", "intake_session")
    for c in ("token_only_when_complete", "input_mode", "pending_attempts_range"):
        op.drop_constraint(c, "intake_session")
    for col in ("correcting", "input_mode", "pending_attempts", "pending_question_id", "last_activity_at",
                "completed_at", "interview_started_at", "token_date", "token"):
        op.drop_column("intake_session", col)
    op.drop_table("question_translation")
    op.drop_table("question")
    op.drop_column("question_set", "history_relevance")
