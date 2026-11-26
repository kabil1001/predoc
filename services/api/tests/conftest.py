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


# ---- feature 002 harness (T017) ---------------------------------------------------------------

from app.ai.schemas import FindingUpdate, Intents, TurnResult  # noqa: E402
from app.ai.turn import ModelUnavailable, RecapRequest, TurnOutcome, TurnRequest  # noqa: E402


class FakeTurnModel:
    """Replays scripted model outputs; records every request. An entry can be a TurnResult, the
    string "refuse", or "unavailable". When the script runs out it defers to the offline model."""

    name = "fake"

    def __init__(self) -> None:
        from app.ai.offline import OfflineTurnModel

        self.script: list[object] = []
        self.requests: list[TurnRequest] = []
        self.recap_text: str | None = None
        self._offline = OfflineTurnModel()

    async def turn(self, req: TurnRequest) -> TurnOutcome:
        self.requests.append(req)
        if not self.script:
            return await self._offline.turn(req)
        item = self.script.pop(0)
        if item == "refuse":
            return TurnOutcome(result=None, refused=True, model="fake")
        if item == "unavailable":
            raise ModelUnavailable("timeout")
        assert isinstance(item, TurnResult)
        return TurnOutcome(result=item, model="fake")

    async def recap(self, req: RecapRequest) -> str | None:
        return self.recap_text


def model_says(utterance_en: str, findings: list[dict] | None = None, next_question_id: str | None = None,
               reply_text: str = "", **intents: bool) -> TurnResult:
    return TurnResult(
        utterance_en=utterance_en,
        findings=[FindingUpdate(**{"status": "answered", "evidence_quote_en": utterance_en, "value_text_en": "", **f})
                  for f in findings or []],
        intents=Intents(**intents), next_action="ask", next_question_id=next_question_id, reply_text=reply_text,
    )


@pytest.fixture
def fake_model(client: TestClient) -> FakeTurnModel:
    model = FakeTurnModel()
    client.app.state.turn_model = model  # type: ignore[attr-defined]
    return model


class Interviewee(Patient):
    """A patient who gets through feature 001 and then talks to PreDoc."""

    def through_demographics(self, lang: str = "hi", sex: str = "male", age: float = 45, role: str = "patient",
                             relation: str | None = None, doctor: str = "DR-0001") -> None:
        self.scan()
        assert self.choose_language(lang).status_code == 200
        assert self.speaker(role, relation).status_code == 200
        assert self.consent().status_code == 200
        self.pick_doctor(doctor)
        r = self.post("/demographics", json={"name": "Test Patient", "age": age, "sex": sex})
        assert r.json()["status"] == "DEMOGRAPHICS", r.text

    def start(self) -> dict:
        r = self.post("/interview")
        assert r.status_code == 200, r.text
        return r.json()

    def say(self, text_: str, lang: str | None = None, confidence: float = 0.95, key: str | None = None):  # type: ignore[no-untyped-def]
        headers = dict(self.headers)
        if key:
            headers["Idempotency-Key"] = key
        lang = lang or self.get().json()["language"]
        return self.c.post(self.url("/turns"), headers=headers,
                           files={"audio": ("a.webm", stt(text_, lang, confidence), "audio/webm")})

    def tap(self, value: str, question_id: str | None = None):  # type: ignore[no-untyped-def]
        return self.post("/turns", json={"tap_value": value, "question_id": question_id})

    def findings(self, engine) -> dict[str, dict]:  # type: ignore[no-untyped-def]
        with engine.connect() as conn:
            rows = conn.execute(text(
                "select id, fact_key, kind, value, status, source_turn_ids, superseded_by from finding "
                "where session_id = :s order by created_at"), {"s": self.id}).mappings().all()
        return {r["fact_key"]: dict(r) for r in rows if r["superseded_by"] is None}


@pytest.fixture
def interviewee(client: TestClient, seeded: None) -> Interviewee:
    return Interviewee(client)
