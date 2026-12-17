from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))


def now_ist() -> datetime:
    return datetime.now(IST).replace(microsecond=0)


def now_iso() -> str:
    return now_ist().isoformat()


def parse_local_time(value: str | None) -> datetime:
    """Parse the client's ISO local time; naive values are treated as IST."""
    if not value:
        return now_ist()
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return now_ist()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=IST)
    return dt
