"""Anonymous per-session token (contracts/patient-api.md, Authorisation rule).

`POST /sessions` returns a random token once; only its SHA-256 hash is stored. Every later
call must send it in the `X-Session-Token` header and may only touch its own session.
"""

import hashlib
import hmac
import secrets
import uuid

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.timeutil import utcnow
from app.db import get_db
from app.intake.models import IntakeSession, SessionStatus

TOKEN_HEADER = "X-Session-Token"


def new_session_token() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    # The token has 256 bits of entropy, so a fast hash is enough (no password stretching needed).
    return hashlib.sha256(token.encode()).hexdigest()


async def get_authorized_session(
    session_id: uuid.UUID,
    x_session_token: str | None = Header(default=None, alias=TOKEN_HEADER),
    db: AsyncSession = Depends(get_db),
) -> IntakeSession:
    if not x_session_token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "missing session token")
    session = await db.get(IntakeSession, session_id)
    # Same response for "no such session" and "wrong token": don't reveal which session ids exist.
    if session is None or not hmac.compare_digest(session.session_secret_hash, hash_token(x_session_token)):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "session token does not match this session")
    await expire_if_due(session, db)
    return session


async def expire_if_due(session: IntakeSession, db: AsyncSession) -> None:
    """A session expires at local midnight of its start day (FR-009); expired links get 410."""
    if session.status != SessionStatus.EXPIRED and utcnow() >= session.expires_at:
        session.status = SessionStatus.EXPIRED
        await db.commit()
    if session.status == SessionStatus.EXPIRED:
        raise HTTPException(status.HTTP_410_GONE, {"status": "EXPIRED", "next_prompt_id": "session_expired"})
