"""Patient API — doctor list and voice match (FR-012, FR-013, FR-016, FR-017)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Request, UploadFile
from pydantic import BaseModel
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.doctors.models import Doctor
from app.doctors.voice_match import Candidate, rank
from app.hospitals.models import Department
from app.intake.auth import get_authorized_session
from app.intake.models import IntakeSession
from app.intake.state import CONSENTED, require

router = APIRouter(prefix="/api/p", tags=["patient"])
AuthorizedSession = Annotated[IntakeSession, Depends(get_authorized_session)]
Db = Annotated[AsyncSession, Depends(get_db)]


def eligible_doctors(hospital_id: uuid.UUID) -> Select[Doctor, str]:
    """Active, visible doctors with a published question set at this hospital (FR-016)."""
    return (
        select(Doctor, Department.name)
        .join(Department, Department.id == Doctor.department_id)
        .where(Doctor.hospital_id == hospital_id, Doctor.active, Doctor.visible_in_list, Doctor.has_published_set)
        .order_by(Doctor.full_name)
    )


class DoctorOut(BaseModel):
    doctor_id: uuid.UUID
    full_name: str
    department: str
    room_no: str | None


class DoctorListOut(BaseModel):
    doctors: list[DoctorOut]
    sorted_by: str = "name"
    # Lets the app tell "no doctors at all" (FR-017 dead-end) from "no search matches".
    eligible_count: int


@router.get("/sessions/{session_id}/doctors", response_model=DoctorListOut)
async def list_doctors(session: AuthorizedSession, db: Db, q: str | None = None) -> DoctorListOut:
    require(session, CONSENTED, "doctor_list")
    base = eligible_doctors(session.hospital_id)
    count = (await db.execute(select(func.count()).select_from(base.subquery()))).scalar_one()
    query = base
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = base.where(or_(Doctor.full_name.ilike(like), Department.name.ilike(like)))
    rows = (await db.execute(query)).all()
    return DoctorListOut(
        doctors=[DoctorOut(doctor_id=d.id, full_name=d.full_name, department=dept, room_no=d.room_no) for d, dept in rows],
        eligible_count=count,
    )


class MatchOut(DoctorOut):
    score: float


class VoiceMatchOut(BaseModel):
    matches: list[MatchOut]


@router.post("/sessions/{session_id}/doctors/voice-match", response_model=VoiceMatchOut)
async def voice_match(
    session: AuthorizedSession, request: Request, db: Db, audio: UploadFile = File(...)
) -> VoiceMatchOut:
    """Top-3 eligible doctors for a spoken name. The clip is transcribed and not stored."""
    from app.intake.router import read_audio

    require(session, CONSENTED, "doctor_voice_match")
    transcript = await request.app.state.speech.transcribe(await read_audio(audio), lang_hint=session.language)
    rows = (await db.execute(eligible_doctors(session.hospital_id))).all()
    by_id = {d.id: (d, dept) for d, dept in rows}
    ranked = rank(transcript.text, [Candidate(d.id, d.full_name, d.room_no) for d, _ in rows])
    return VoiceMatchOut(matches=[
        MatchOut(doctor_id=c.doctor_id, full_name=c.full_name, department=by_id[c.doctor_id][1],
                 room_no=c.room_no, score=s)
        for c, s in ranked
    ])
