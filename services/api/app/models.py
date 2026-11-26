"""Import every model so Alembic and the metadata see all tables."""

from app.doctors.models import Doctor, QuestionSet  # noqa: F401
from app.hospitals.models import Department, Hospital  # noqa: F401
from app.intake.models import Consent, Finding, IdempotencyRecord, IntakeSession, Turn  # noqa: F401
from app.question_sets.models import Question, QuestionTranslation  # noqa: F401
