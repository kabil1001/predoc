"""Read-only access to the question set locked on a session (T010). Cached per set id: a
published set never changes (republishing creates a new set), so the cache can't go stale."""

import uuid
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.doctors.models import QuestionSet
from app.question_sets.models import Question, QuestionTranslation


@dataclass(frozen=True)
class QuestionDef:
    key: str
    group: str
    symptom_keys: tuple[str, ...]
    fact_key: str
    answer_type: str
    choices: Any
    always_ask: bool
    locked: bool
    condition: dict[str, Any] | None
    priority: int
    text: dict[str, str]  # lang -> wording

    @property
    def is_template(self) -> bool:
        return "*" in self.symptom_keys


@dataclass(frozen=True)
class LoadedSet:
    id: uuid.UUID
    questions: tuple[QuestionDef, ...]
    history_relevance: dict[str, list[str]] = field(default_factory=dict)

    def by_key(self, key: str) -> QuestionDef | None:
        return next((q for q in self.questions if q.key == key), None)


_cache: dict[uuid.UUID, LoadedSet] = {}


async def load_question_set(db: AsyncSession, set_id: uuid.UUID) -> LoadedSet:
    if set_id in _cache:
        return _cache[set_id]
    qs = await db.get(QuestionSet, set_id)
    rows = (await db.execute(
        select(Question).where(Question.question_set_id == set_id, Question.enabled)
        .order_by(Question.priority, Question.sort_order)
    )).scalars().all()
    translations: dict[uuid.UUID, dict[str, str]] = {}
    if rows:
        for t in (await db.execute(
            select(QuestionTranslation).where(QuestionTranslation.question_id.in_([r.id for r in rows]))
        )).scalars():
            translations.setdefault(t.question_id, {})[t.lang] = t.text
    loaded = LoadedSet(
        id=set_id,
        questions=tuple(
            QuestionDef(
                key=r.key, group=r.group, symptom_keys=tuple(r.symptom_keys or ()), fact_key=r.fact_key,
                answer_type=r.answer_type, choices=r.choices, always_ask=r.always_ask, locked=r.locked,
                condition=r.condition, priority=r.priority, text=translations.get(r.id, {}),
            )
            for r in rows
        ),
        history_relevance=(qs.history_relevance if qs else {}) or {},
    )
    _cache[set_id] = loaded
    return loaded
