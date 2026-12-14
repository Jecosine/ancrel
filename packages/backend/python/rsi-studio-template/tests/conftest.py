import asyncio
import json
import subprocess
import time
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, BinaryIO

import httpx
import pytest
from ancrel_rsi_studio_template.adapters.commit import PromptApprovalPolicy
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.preview_runtime import PreviewRuntime
from fastapi.testclient import TestClient

from test_support import schema_validator

ENVELOPE = schema_validator("cli-envelope.v1.json")


def installed_cli(*args: str, exit_code: int) -> dict[str, Any]:
    proc = subprocess.run(
        ["ancrel-prompt-studio", *args, "--json"], capture_output=True, timeout=10, check=False
    )
    assert proc.returncode == exit_code, (proc.stdout, proc.stderr)
    result: dict[str, Any] = json.loads(proc.stdout)
    ENVELOPE.validate(result)
    assert result["exitCode"] == exit_code
    return result


def wait_for_health(
    client: httpx.Client,
    proc: subprocess.Popen[bytes],
    stdout: BinaryIO,
    stderr: BinaryIO,
    *,
    timeout: float = 20,
) -> None:
    # The host inherits a listening socket. A request can queue during startup.
    deadline = time.monotonic() + timeout
    last = "no response"
    backoff = 0.02
    while (remaining := deadline - time.monotonic()) > 0 and proc.poll() is None:
        try:
            response = client.get("/api/v1/health", timeout=remaining)
            if response.status_code == 200:
                return
            last = f"{response.status_code} {response.text}"
        except httpx.HTTPError as exc:
            last = repr(exc)
        try:
            proc.wait(timeout=min(backoff, max(0, deadline - time.monotonic())))
        except subprocess.TimeoutExpired:
            backoff = min(1, backoff * 2)

    def tail(stream: BinaryIO) -> str:
        stream.seek(max(0, stream.tell() - 4096))
        return stream.read().decode(errors="replace")

    pytest.fail(
        f"Host readiness failed (exit={proc.poll()}, last HTTP={last})\n"
        f"stdout: {tail(stdout)}\nstderr: {tail(stderr)}"
    )


class StudioClock:
    def __init__(self) -> None:
        self.now = datetime(2026, 1, 1, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


@pytest.fixture
def studio_clock() -> StudioClock:
    return StudioClock()


class SilentNotifier:
    """Drop every wakeup to exercise the log's independent replay path."""

    async def publish(self, task_id: str, seq: int) -> None:
        pass

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        await asyncio.Event().wait()
        yield 0


class RecordingStore(PreviewRuntime):
    def __init__(self, clock: StudioClock) -> None:
        super().__init__(clock=clock)
        self.migrated = False

    def migrate(self) -> None:
        self.migrated = True


@pytest.fixture
def client(tmp_path: Path, studio_clock: StudioClock) -> Iterator[TestClient]:
    runtime = RecordingStore(studio_clock)
    app = create_app(
        store=runtime,
        clock=studio_clock,
        event_log=runtime,
        notifier=SilentNotifier(),
        workspace=tmp_path,
        poll_seconds=0.01,
        policy=PromptApprovalPolicy("allow_unverified_with_ack"),
    )
    assert runtime.migrated
    with TestClient(app) as client:
        yield client
