"""Load demo seed data: `uv run python -m app.seed [--reset]` (idempotent per hospital slug)."""

import argparse
import asyncio
import uuid
from pathlib import Path

import anyio
import yaml
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.common.timeutil import utcnow
from app.config import get_settings
from app.db import make_engine
from app.doctors.models import Doctor, QuestionSet, QuestionSetStatus
from app.hospitals.models import Department, Hospital
from app.question_sets.starter import load_into_set, read_starter


async def seed_hospital(db: AsyncSession, path: Path) -> Hospital:
    data = yaml.safe_load(await anyio.Path(path).read_text(encoding="utf-8"))
    h = data["hospital"]
    existing = (await db.execute(select(Hospital).where(Hospital.public_slug == h["public_slug"]))).scalar_one_or_none()
    if existing:
        return existing
    hospital = Hospital(id=uuid.uuid4(), name=h["name"], public_slug=h["public_slug"],
                        local_language=h["local_language"], languages=h["languages"])
    db.add(hospital)
    await db.flush()
    depts: dict[str, Department] = {}
    for d in data["departments"]:
        depts[d["key"]] = Department(id=uuid.uuid4(), hospital_id=hospital.id, name=d["name"],
                                     starter_set_key=d.get("starter_set_key"))
        db.add(depts[d["key"]])
    await db.flush()
    for doc in data["doctors"]:
        doctor = Doctor(
            id=uuid.uuid4(), doctor_code=doc["doctor_code"], hospital_id=hospital.id,
            department_id=depts[doc["department"]].id, full_name=doc["full_name"],
            room_no=doc.get("room_no"), active=doc.get("active", True),
            visible_in_list=doc.get("visible_in_list", True),
        )
        db.add(doctor)
        await db.flush()
        if doc.get("published"):
            key = depts[doc["department"]].starter_set_key or "general-medicine"
            starter = await read_starter(path.parents[1] / "starter-sets" / f"{key}.yaml")
            qs = QuestionSet(id=uuid.uuid4(), doctor_id=doctor.id, status=QuestionSetStatus.PUBLISHED,
                             published_at=utcnow(), copied_from=f"{key}@{starter['_meta']['version']}",
                             history_relevance=starter.get("history_relevance", {}))
            db.add(qs)
            await db.flush()
            await load_into_set(db, qs.id, starter)
    await db.commit()
    return hospital


async def reset(db: AsyncSession) -> None:
    from app.intake.models import Consent, Finding, IdempotencyRecord, IntakeSession, Turn
    from app.question_sets.models import Question, QuestionTranslation

    for model in (IdempotencyRecord, Finding, Turn, Consent, IntakeSession, QuestionTranslation, Question,
                  QuestionSet, Doctor, Department, Hospital):
        await db.execute(delete(model))
    await db.commit()


async def main(do_reset: bool) -> None:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    async with async_sessionmaker(engine, expire_on_commit=False)() as db:
        if do_reset:
            await reset(db)
        for path in sorted((settings.seed_dir / "hospitals").glob("*.yaml")):
            hospital = await seed_hospital(db, path)
            print(f"seeded {hospital.public_slug}")
    await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true")
    asyncio.run(main(parser.parse_args().reset))
