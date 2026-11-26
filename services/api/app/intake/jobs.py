"""Scheduled jobs (EventBridge Scheduler → ECS task in production, §8.3/§12):

  uv run python -m app.intake.jobs abandon   # every 5 min: INTERVIEW idle > 30 min → ABANDONED (T062)
  uv run python -m app.intake.jobs purge     # daily 02:00 IST: delete patient data past delete_after (T070)

Only counts are logged (Article V).
"""

import argparse
import asyncio
from typing import Any

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.common.logging import configure_logging, log_event
from app.common.timeutil import utcnow
from app.config import get_settings
from app.db import make_engine
from app.intake import idempotency
from app.intake.interview import ABANDON_AFTER
from app.intake.models import IntakeSession, SessionStatus


async def abandon_idle(db: AsyncSession) -> int:
    res = await db.execute(
        update(IntakeSession)
        .where(IntakeSession.status == SessionStatus.INTERVIEW, IntakeSession.last_activity_at < utcnow() - ABANDON_AFTER)
        .values(status=SessionStatus.ABANDONED)
    )
    await db.commit()
    count = getattr(res, "rowcount", 0) or 0
    log_event("job_abandon", count=count)
    return count


async def purge_expired(db: AsyncSession, blobs: Any) -> int:
    """Deletes sessions past delete_after; consent, turns, findings and idempotency records
    cascade. Also deletes each session's audio prefix (the S3 lifecycle rule is the backstop)."""
    rows = (await db.execute(
        select(IntakeSession.id, IntakeSession.hospital_id).where(IntakeSession.delete_after < utcnow())
    )).all()
    clips = 0
    for sid, hid in rows:
        # Audio keys are audio/{hospital}/{date}/{session}/…; list by hospital and match the session.
        clips += await blobs.delete_session_audio(str(hid), str(sid))
    if rows:
        await db.execute(delete(IntakeSession).where(IntakeSession.id.in_([r[0] for r in rows])))
    await idempotency.purge_old(db)
    await db.commit()
    log_event("job_purge", count=len(rows), stage=f"clips:{clips}")
    return len(rows)


async def main(job: str) -> None:
    from app.main import build_blob_store

    configure_logging()
    settings = get_settings()
    engine = make_engine(settings.database_url)
    async with async_sessionmaker(engine, expire_on_commit=False)() as db:
        if job == "abandon":
            await abandon_idle(db)
        else:
            await purge_expired(db, build_blob_store(settings))
    await engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("job", choices=["abandon", "purge"])
    asyncio.run(main(parser.parse_args().job))
