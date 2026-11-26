"""T062 abandon sweep and T070 retention purge (Article V, §8.3)."""

import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.common.blobstore import LocalBlobStore
from app.db import make_engine
from app.intake.jobs import abandon_idle, purge_expired
from tests.conftest import Interviewee


def _run(settings, fn, *args):  # type: ignore[no-untyped-def]
    async def go():  # type: ignore[no-untyped-def]
        engine = make_engine(settings.database_url)
        async with async_sessionmaker(engine, expire_on_commit=False)() as s:
            out = await fn(s, *args)
        await engine.dispose()
        return out
    return asyncio.run(go())


def test_abandon_sweep(interviewee: Interviewee, db, settings) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    assert _run(settings, abandon_idle) == 0
    with db.begin() as conn:
        conn.execute(text("update intake_session set last_activity_at = now() - interval '31 minutes'"))
    assert _run(settings, abandon_idle) == 1
    with db.connect() as conn:
        assert conn.execute(text("select status from intake_session")).scalar_one() == "ABANDONED"


def test_purge_deletes_rows_and_audio(interviewee: Interviewee, db, settings) -> None:  # type: ignore[no-untyped-def]
    interviewee.through_demographics()
    interviewee.start()
    interviewee.say("bukhar hai")
    blobs = LocalBlobStore(settings.local_blob_dir)
    assert any(settings.local_blob_dir.rglob("*.webm"))
    assert _run(settings, purge_expired, blobs) == 0  # nothing expired yet
    with db.begin() as conn:
        conn.execute(text("update intake_session set delete_after = now() - interval '1 day'"))
    assert _run(settings, purge_expired, blobs) == 1
    with db.connect() as conn:
        for table in ("intake_session", "turn", "finding", "consent"):
            assert conn.execute(text(f"select count(*) from {table}")).scalar_one() == 0, table
    assert not any(settings.local_blob_dir.rglob("*.webm"))
