"""Idempotent turns (T061; research.md §10): a retried request with the same Idempotency-Key
returns the stored response, so a dropped connection never double-counts a turn."""

import uuid
from datetime import timedelta
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.timeutil import utcnow
from app.intake.models import IdempotencyRecord

KEEP_FOR = timedelta(hours=24)


async def lookup(db: AsyncSession, session_id: uuid.UUID, key: str | None) -> IdempotencyRecord | None:
    if not key:
        return None
    return (await db.execute(
        select(IdempotencyRecord).where(IdempotencyRecord.session_id == session_id, IdempotencyRecord.key == key)
    )).scalar_one_or_none()


def remember(db: AsyncSession, session_id: uuid.UUID, key: str | None, body: dict[str, Any], status_code: int = 200) -> None:
    """Added to the same transaction as the turn, so both commit or neither does."""
    if key:
        db.add(IdempotencyRecord(session_id=session_id, key=key[:128], status_code=status_code, response=body))


async def purge_old(db: AsyncSession) -> int:
    res = await db.execute(delete(IdempotencyRecord).where(IdempotencyRecord.created_at < utcnow() - KEEP_FOR))
    return getattr(res, "rowcount", 0) or 0
