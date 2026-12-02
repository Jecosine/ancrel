"""One instance per output stream. Credential fields are masked through end of line."""

import re
from collections.abc import Iterable

from ancrel_task_runtime.models import JsonObject, RunLease, TaskEvent
from ancrel_task_runtime.ports import RunContextProtocol
from pydantic import JsonValue

MASK = "[REDACTED]"
_CREDENTIAL = (
    r"(?i:\b(?:bearer|basic)[ \t]+[^\r\n]+"
    r"|[\"']?\b(?:authorization|api[_-]?key|password|access[_-]?token|secret[_-]?key)"
    r"[\"']?[ \t]*[:=][ \t]*[^\r\n]+"
    r"|\b(?:sk-|gh[pousr]_|github_pat_)[A-Za-z0-9_-]{8,})"
)


class StreamRedactor:
    def __init__(self, secrets: Iterable[str] = (), *, buffer_limit: int = 65536) -> None:
        literals = sorted({s for s in secrets if s}, key=len, reverse=True)
        self._pattern = re.compile("|".join([*(re.escape(s) for s in literals), _CREDENTIAL]))
        self._retain = max((len(s) - 1 for s in literals), default=0)
        self._buffer = ""
        self._limit = buffer_limit
        self._suppressed = False

    def feed(self, chunk: str) -> str:
        if self._suppressed:
            return ""
        self._buffer += chunk
        # Keep the incomplete line (credential length is unbounded) and enough suffix
        # for any registered literal spanning the newline.
        cut = self._buffer.rfind("\n", 0, max(0, len(self._buffer) - self._retain)) + 1
        for match in self._pattern.finditer(self._buffer):
            if match.start() < cut < match.end():
                cut = match.start()
                break
        ready, self._buffer = self._buffer[:cut], self._buffer[cut:]
        result = self._pattern.sub(MASK, ready)
        if len(self._buffer) > self._limit:
            self._suppressed = True
            self._buffer = ""
            return result + MASK
        return result

    def finish(self) -> str:
        result = self._pattern.sub(MASK, self._buffer)
        self._buffer = ""
        return result


class RedactionPolicy:
    def __init__(self, secrets: Iterable[str] = ()) -> None:
        self.secrets = tuple(secrets)

    def text(self, value: str) -> str:
        stream = StreamRedactor(self.secrets)
        return stream.feed(value) + stream.finish()

    def value(self, value: JsonValue) -> JsonValue:
        if isinstance(value, str):
            return self.text(value)
        if isinstance(value, list):
            return [self.value(v) for v in value]
        if isinstance(value, dict):
            return self.object(value)
        return value

    def object(self, record: JsonObject) -> JsonObject:
        return {
            self.text(k): (
                MASK
                if re.fullmatch(
                    r"authorization|api[_-]?key|password|access[_-]?token|secret[_-]?key", k, re.I
                )
                else self.value(v)
            )
            for k, v in record.items()
        }


class RedactedDeltaStream:
    """Flush before non-delta or terminal events on the same fenced run."""

    def __init__(self, ctx: RunContextProtocol, policy: RedactionPolicy) -> None:
        self.ctx = ctx
        self.stream = StreamRedactor(policy.secrets)

    @property
    def lease(self) -> RunLease:
        return self.ctx.lease

    def feed(self, chunk: str) -> TaskEvent | None:
        text = self.stream.feed(chunk)
        return self.ctx.emit("delta", {"text": text}) if text else None

    def finish(self) -> TaskEvent | None:
        text = self.stream.finish()
        return self.ctx.emit("delta", {"text": text}) if text else None
