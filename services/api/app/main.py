from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.common.blobstore import LocalBlobStore, S3BlobStore
from app.common.logging import configure_logging, request_log_middleware
from app.config import Settings, get_settings
from app.db import make_engine
from app.speech.provider import build_speech_provider


def build_blob_store(settings: Settings) -> LocalBlobStore | S3BlobStore:
    if settings.blob_store == "s3":
        return S3BlobStore(settings.s3_bucket, settings.s3_kms_key_id)
    return LocalBlobStore(settings.local_blob_dir)


def build_turn_model(settings: Settings):  # type: ignore[no-untyped-def]
    key = settings.anthropic_api_key.get_secret_value()
    if settings.turn_model == "claude" or (settings.turn_model == "auto" and key):
        from app.ai.client import ClaudeTurnModel

        return ClaudeTurnModel(api_key=key, model=settings.anthropic_model)
    from app.ai.offline import OfflineTurnModel

    return OfflineTurnModel()


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(settings.database_url)
        app.state.sessionmaker = async_sessionmaker(engine, expire_on_commit=False)
        yield
        await engine.dispose()

    configure_logging()
    app = FastAPI(title="PreDoc API", version="0.1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.speech = build_speech_provider(
        settings.speech_provider, api_key=settings.sarvam_api_key.get_secret_value(), base_url=settings.sarvam_base_url
    )
    app.state.blobs = build_blob_store(settings)
    app.state.turn_model = build_turn_model(settings)
    app.middleware("http")(request_log_middleware)

    from app.doctors.router import router as doctors_router
    from app.hospitals.router import router as hospitals_router
    from app.intake.interview_router import router as interview_router
    from app.intake.router import router as intake_router

    app.include_router(hospitals_router)
    app.include_router(intake_router)
    app.include_router(interview_router)
    app.include_router(doctors_router)

    # Dev only: serve pre-synthesised prompt audio (CloudFront serves it when deployed, §6.3).
    if settings.prompt_audio_base_url.startswith("/"):
        settings.prompt_audio_dir.mkdir(parents=True, exist_ok=True)
        app.mount(settings.prompt_audio_base_url, StaticFiles(directory=settings.prompt_audio_dir), name="prompt-audio")
    return app


app = create_app() if __name__ != "__main__" else None
