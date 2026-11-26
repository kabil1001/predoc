"""Load an engineer-provided starter set (seed/starter-sets/{key}.yaml) into a question_set row.
Stand-in for feature 005, where each doctor copies, edits and publishes their own set."""

import uuid
from pathlib import Path
from typing import Any

import anyio
import yaml
from sqlalchemy.ext.asyncio import AsyncSession

from app.question_sets.models import Question, QuestionTranslation


async def read_starter(path: Path) -> dict[str, Any]:
    return yaml.safe_load(await anyio.Path(path).read_text(encoding="utf-8"))


async def load_into_set(db: AsyncSession, question_set_id: uuid.UUID, starter: dict[str, Any]) -> int:
    for q in starter["questions"]:
        question = Question(
            id=uuid.uuid4(), question_set_id=question_set_id, key=q["id"], group=q["group"],
            symptom_keys=q.get("symptom_keys", []), fact_key=q["fact_key"], answer_type=q["answer_type"],
            choices=q.get("choices"), required=q.get("required", True), enabled=q.get("enabled", True),
            always_ask=q.get("always_ask", False), locked=q.get("locked", False), condition=q.get("condition"),
            priority=q.get("priority", 100), sort_order=q.get("sort_order", q.get("priority", 100)),
        )
        db.add(question)
        await db.flush()
        for lang, text in q["text"].items():
            db.add(QuestionTranslation(id=uuid.uuid4(), question_id=question.id, lang=lang, text=text))
    return len(starter["questions"])
