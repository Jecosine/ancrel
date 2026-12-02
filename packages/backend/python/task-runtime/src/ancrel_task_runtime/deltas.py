"""Event-loop-local text buffer. Timer and explicit barriers use the same fenced sink."""

import asyncio
from collections.abc import Callable


class DeltaCoalescer:
    def __init__(
        self, write: Callable[[str], None], *, max_bytes: int = 2048, window_seconds: float = 0.25
    ) -> None:
        if max_bytes < 1 or window_seconds <= 0:
            raise ValueError("Coalescing thresholds must be positive")
        self._write = write
        self._limit = max_bytes
        self._window = window_seconds
        self._bytes = 0
        self._pieces: list[str] = []
        self._timer: asyncio.TimerHandle | None = None
        self._error: Exception | None = None

    def push(self, text: str) -> None:
        if self._error:
            raise self._error
        if not text:
            return
        if not self._pieces:
            self._timer = asyncio.get_running_loop().call_later(self._window, self._on_timeout)
        self._pieces.append(text)
        self._bytes += len(text.encode())
        if self._bytes >= self._limit:
            self.flush()

    def _on_timeout(self) -> None:
        try:
            self.flush()
        except Exception as exc:
            self._error = exc

    def flush(self) -> None:
        if self._error:
            raise self._error
        if self._pieces:
            self._write("".join(self._pieces))
            self.discard()

    def discard(self) -> None:
        if self._timer:
            self._timer.cancel()
            self._timer = None
        self._pieces.clear()
        self._bytes = 0
