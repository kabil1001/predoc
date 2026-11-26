"""Async SQLAlchemy engine and session dependency."""

from collections.abc import AsyncIterator

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool


class Base(DeclarativeBase):
    pass


def make_engine(url: str) -> AsyncEngine:
    # NullPool: the POC runs at ~100 intakes/day (NFR-03), and it keeps tests free of
    # cross-event-loop connection reuse.
    return create_async_engine(url, poolclass=NullPool)


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    maker: async_sessionmaker[AsyncSession] = request.app.state.sessionmaker
    async with maker() as session:
        yield session
