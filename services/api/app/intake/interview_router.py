"""Patient API — voice intake (specs/002-voice-intake/contracts/patient-api.md)."""

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.intake import idempotency
from app.intake.auth import get_authorized_session
from app.intake.interview import Interview, TurnInput
from app.intake.models import InputMode, IntakeSession, SessionStatus

router = APIRouter(prefix="/api/p", tags=["patient"])
AuthorizedSession = Annotated[IntakeSession, Depends(get_authorized_session)]
Db = Annotated[AsyncSession, Depends(get_db)]
MAX_CLIP_BYTES = 1_500_000  # ~30 s of 16 kbps Opus is ~60 KB; generous for MP4/AAC on iOS


class TapOptionOut(BaseModel):
    value: str
    label: str


class PromptOut(BaseModel):
    caption: str
    audio_base64: str | None = None
    question_id: str | None = None
    input: Literal["voice", "voice_or_tap"] = "voice"
    tap_options: list[TapOptionOut] | None = None


class RecapOut(BaseModel):
    caption: str
    audio_base64: str | None = None


class InterviewOut(BaseModel):
    status: str
    prompt: PromptOut | None = None
    recap: RecapOut | None = None
    urgent_alert: bool | None = None
    elapsed_seconds: int | None = None
    time_limit_seconds: int | None = None
    token: str | None = None
    token_caption: str | None = None
    token_audio_base64: str | None = None


def interview(request: Request, db: AsyncSession) -> Interview:
    st = request.app.state
    return Interview(db=db, settings=st.settings, speech=st.speech, blobs=st.blobs, model=st.turn_model)


@router.post("/sessions/{session_id}/interview", response_model=InterviewOut, response_model_exclude_none=True)
async def start_interview(session: AuthorizedSession, request: Request, db: Db) -> dict[str, Any]:
    """DEMOGRAPHICS → INTERVIEW handoff; afterwards re-issues the current prompt (T036)."""
    return await interview(request, db).start(session)


@router.post("/sessions/{session_id}/turns", response_model=InterviewOut, response_model_exclude_none=True)
async def post_turn(
    session: AuthorizedSession,
    request: Request,
    db: Db,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> Any:
    """One patient answer: a voice clip (multipart `audio`, optional `question_id`) or a tap
    (JSON `{question_id, tap_value}`). FR-001–FR-010, FR-012–FR-018."""
    if (stored := await idempotency.lookup(db, session.id, idempotency_key)) is not None:
        return JSONResponse(stored.response, status_code=stored.status_code)
    ctype = request.headers.get("content-type", "")
    if ctype.startswith("application/json"):
        body = await request.json()
        if not isinstance(body, dict) or not isinstance(body.get("tap_value"), str):
            raise HTTPException(422, {"error": "tap_value required"})
        inp = TurnInput(tap_value=body["tap_value"], question_id=body.get("question_id"))
    else:
        form = await request.form()
        audio = form.get("audio")
        if not isinstance(audio, UploadFile) and not hasattr(audio, "read"):
            raise HTTPException(422, {"error": "audio required"})
        data = await audio.read()  # type: ignore[union-attr]
        if len(data) > MAX_CLIP_BYTES:
            raise HTTPException(413, {"error": "clip too large"})
        qid = form.get("question_id")
        inp = TurnInput(audio=data, content_type=getattr(audio, "content_type", None) or "audio/webm",
                        question_id=qid if isinstance(qid, str) else None)
    out = await interview(request, db).turn(session, inp)
    out = InterviewOut.model_validate(out).model_dump(exclude_none=True)
    idempotency.remember(db, session.id, idempotency_key, out)
    await db.commit()
    return out


class ConfirmIn(BaseModel):
    confirmed: bool


@router.post("/sessions/{session_id}/recap/confirm", response_model=InterviewOut, response_model_exclude_none=True)
async def confirm_recap(body: ConfirmIn, session: AuthorizedSession, request: Request, db: Db) -> dict[str, Any]:
    """Confirm → token (FR-011, FR-019); not confirmed → back to INTERVIEW for one correction."""
    out = await interview(request, db).confirm_recap(session, body.confirmed)
    await db.commit()
    return out


class InputModeIn(BaseModel):
    input_mode: Literal["tap"]


@router.post("/sessions/{session_id}/input-mode", response_model=InterviewOut, response_model_exclude_none=True)
async def set_input_mode(body: InputModeIn, session: AuthorizedSession, request: Request, db: Db) -> dict[str, Any]:
    """The device can't record or recognise speech: every prompt now offers taps (research.md §8)."""
    if session.status != SessionStatus.INTERVIEW:
        raise HTTPException(409, {"error": "wrong_state", "status": session.status})
    session.input_mode = InputMode.TAP
    out = await interview(request, db).view(session)
    await db.commit()
    return out


