from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo


def utcnow() -> datetime:
    return datetime.now(UTC)


def next_local_midnight(at: datetime, tz_name: str) -> datetime:
    """Midnight local time at the end of the day `at` falls on (FR-009), returned in UTC."""
    tz = ZoneInfo(tz_name)
    local = at.astimezone(tz)
    midnight = datetime(local.year, local.month, local.day, tzinfo=tz) + timedelta(days=1)
    return midnight.astimezone(UTC)
