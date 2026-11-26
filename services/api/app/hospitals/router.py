from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_db
from app.hospitals.models import Hospital

router = APIRouter(prefix="/api/p", tags=["patient"])


class HospitalOut(BaseModel):
    name: str
    languages: list[str]
    local_language: str
    prompt_audio_base_url: str


async def hospital_by_slug(db: AsyncSession, slug: str) -> Hospital:
    hospital = (await db.execute(select(Hospital).where(Hospital.public_slug == slug))).scalar_one_or_none()
    if hospital is None:
        raise HTTPException(404, {"error": "unknown_hospital", "next_prompt_id": "invalid_qr"})
    return hospital


@router.get("/hospitals/{slug}", response_model=HospitalOut)
async def get_hospital(slug: str, request: Request, db: AsyncSession = Depends(get_db)) -> HospitalOut:
    """Resolve the hospital from the QR code slug (FR-001)."""
    hospital = await hospital_by_slug(db, slug)
    return HospitalOut(
        name=hospital.name,
        languages=hospital.languages,
        local_language=hospital.local_language,
        prompt_audio_base_url=request.app.state.settings.prompt_audio_base_url,
    )
