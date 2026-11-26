"""Shared fixtures: a real Postgres test database (migrated once per run, truncated per test),
the seeded demo hospital, and a TestClient wired to the fake speech provider and a temp blob dir."""

import json
import os
from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path

import pytest

os.environ.setdefault("PREDOC_DATABASE_URL", "postgresql+asyncpg://localhost/predoc_test")

from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402

from app.config import Settings  # noqa: E402

API_DIR = Path(__file__).resolve().parents[1]
SYNC_URL = os.environ["PREDOC_DATABASE_URL"].replace("+asyncpg", "+psycopg")
TABLES_TO_KEEP = {"alembic_version"}


@pytest.fixture(scope="session")
def migrated_db() -> Iterator[None]:
    cfg = Config(str(API_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_DIR / "migrations"))
    cfg.set_main_option("sqlalchemy.url", SYNC_URL)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(scope="session")
def sync_engine(migrated_db: None):  # type: ignore[no-untyped-def]
    engine = create_engine(SYNC_URL)
    yield engine
    engine.dispose()


@pytest.fixture
def db(sync_engine):  # type: ignore[no-untyped-def]
    """Clean database for every test; yields a sync engine for direct assertions/setup."""
    with sync_engine.begin() as conn:
        tables = [
            r[0] for r in conn.execute(text("select tablename from pg_tables where schemaname='public'"))
            if r[0] not in TABLES_TO_KEEP
        ]
        if tables:
            conn.execute(text(f"truncate {', '.join(tables)} cascade"))
    yield sync_engine


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(
        database_url=os.environ["PREDOC_DATABASE_URL"],
        speech_provider="fake",
        blob_store="local",
        local_blob_dir=tmp_path / "blobs",
        prompt_audio_dir=tmp_path / "prompt-audio",
    )


@pytest.fixture
def client(db, settings: Settings) -> Iterator[TestClient]:  # type: ignore[no-untyped-def]
    from app.main import create_app

    with TestClient(create_app(settings)) as c:
        yield c


@pytest.fixture
def seeded(client: TestClient, settings: Settings) -> None:
    """The demo hospital: 3 eligible doctors + inactive, unpublished and hidden ones."""
    import asyncio

    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.db import make_engine
    from app.seed import seed_hospital

    async def _seed() -> None:
        engine = make_engine(settings.database_url)
        async with async_sessionmaker(engine, expire_on_commit=False)() as s:
            await seed_hospital(s, settings.seed_dir / "hospitals" / "city-general.yaml")
        await engine.dispose()

    asyncio.run(_seed())


# ---- helpers -------------------------------------------------------------------------------

def stt(text_: str, lang: str = "hi", confidence: float = 0.95, candidates: list | None = None) -> bytes:
    """A mocked-STT audio clip understood by FakeSpeechProvider."""
    payload: dict = {"text": text_, "lang": lang, "confidence": confidence}
    if candidates:
        payload["candidates"] = candidates
    return json.dumps(payload).encode()


class Patient:
    """Drives one patient session through the API, the way the patient app does."""

    def __init__(self, client: TestClient) -> None:
        self.c = client
        self.id: str | None = None
        self.headers: dict[str, str] = {}

    def scan(self, slug: str = "city-general") -> dict:
        assert self.c.get(f"/api/p/hospitals/{slug}").status_code == 200
        r = self.c.post("/api/p/sessions", json={"hospital_slug": slug})
        assert r.status_code == 201, r.text
        body = r.json()
        self.id = body["session_id"]
        self.headers = {"X-Session-Token": body["session_token"]}
        return body

    def url(self, suffix: str = "") -> str:
        return f"/api/p/sessions/{self.id}{suffix}"

    def get(self, suffix: str = "", **kw):  # type: ignore[no-untyped-def]
        return self.c.get(self.url(suffix), headers=self.headers, **kw)

    def post(self, suffix: str, **kw):  # type: ignore[no-untyped-def]
        return self.c.post(self.url(suffix), headers=self.headers, **kw)

    def choose_language(self, lang: str = "hi"):  # type: ignore[no-untyped-def]
        return self.post("/language", json={"lang": lang})

    def speaker(self, role: str = "patient", relation: str | None = None):  # type: ignore[no-untyped-def]
        body: dict = {"role": role}
        if relation:
            body["relation"] = relation
        return self.post("/speaker", json=body)

    def consent(self, given: bool = True, method: str = "tap"):  # type: ignore[no-untyped-def]
        return self.post("/consent", data={"given": str(given).lower(), "method": method})

    def through_consent(self, lang: str = "hi") -> None:
        self.scan()
        assert self.choose_language(lang).status_code == 200
        assert self.speaker().status_code == 200
        assert self.consent().status_code == 200

    def pick_doctor(self, code: str = "DR-0001") -> dict:
        docs = self.get("/doctors").json()["doctors"]
        target = next(d for d in docs if d["full_name"] == DOCTOR_NAMES[code])
        r = self.post("/doctor", json={"doctor_id": target["doctor_id"]})
        assert r.status_code == 200, r.text
        return r.json()


DOCTOR_NAMES = {
    "DR-0001": "Dr. Anita Rao", "DR-0002": "Dr. Rajesh Mehta", "DR-0003": "Dr. Farah Khan",
    "DR-0004": "Dr. Suresh Iyer", "DR-0005": "Dr. Priya Nair", "DR-0006": "Dr. Vikram Singh",
}


@pytest.fixture
def patient(client: TestClient, seeded: None) -> Patient:
    return Patient(client)


def backdate_session(engine, session_id: str, days: int = 1) -> None:  # type: ignore[no-untyped-def]
    """Move a session's start/expiry into the past (quickstart Scenario E)."""
    with engine.begin() as conn:
        conn.execute(
            text("update intake_session set started_at = started_at - :d, expires_at = expires_at - :d where id = :id"),
            {"d": timedelta(days=days), "id": session_id},
        )


def pytest_configure(config) -> None:  # type: ignore[no-untyped-def]
    import re

    root = Path(__file__).parent / "acceptance"
    tags = set()
    for feature in root.glob("*.feature"):
        tags |= set(re.findall(r"@([A-Za-z][\w-]+)", feature.read_text(encoding="utf-8")))
    for tag in sorted(tags):
        config.addinivalue_line("markers", f"{tag}: requirement traceability tag")
