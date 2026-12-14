"""Normalize host clocks to aware UTC instants at the studio boundary."""

from collections.abc import Callable
from datetime import UTC, datetime

type Clock = Callable[[], datetime] | Callable[[], float]


def utc_clock(source: Clock) -> Callable[[], datetime]:
    def read() -> datetime:
        value = source()
        if isinstance(value, datetime):
            if value.utcoffset() is None:
                raise ValueError("Studio clock must return an aware datetime")
            return value.astimezone(UTC)
        return datetime.fromtimestamp(value, UTC)

    return read
