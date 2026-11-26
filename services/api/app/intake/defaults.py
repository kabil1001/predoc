"""Session-creation defaults (T015): expiry at local midnight (FR-009) and the shared
retention boundary (Constitution Article V, §8.3: created_at + 180 days)."""

from datetime import datetime, timedelta

from app.common.timeutil import next_local_midnight


def session_timestamps(now: datetime, tz_name: str, retention_days: int) -> dict[str, datetime]:
    return {
        "started_at": now,
        "expires_at": next_local_midnight(now, tz_name),
        "delete_after": now + timedelta(days=retention_days),
    }
