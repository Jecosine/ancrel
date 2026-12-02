import asyncio
import json
import subprocess
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from typing import Any

import pytest
from ancrel_rsi_studio_template.adapters.commit import PromptApprovalPolicy
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.preview_runtime import PreviewRuntime
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

ROOT = Path(__file__).resolve().parents[5]
SCHEMAS = {p.name: json.loads(p.read_bytes()) for p in (ROOT / "schemas").glob("*.v1.json")}
REGISTRY = Registry().with_resources(
    (name, Resource.from_contents(schema)) for name, schema in SCHEMAS.items()
)
ENVELOPE = Draft202012Validator(
    SCHEMAS["cli-envelope.v1.json"], registry=REGISTRY, format_checker=FormatChecker()
)


def installed_cli(*args: str, exit_code: int) -> dict[str, Any]:
    proc = subprocess.run(
        ["ancrel-prompt-studio", *args, "--json"], capture_output=True, timeout=10, check=False
    )
    assert proc.returncode == exit_code, (proc.stdout, proc.stderr)
    result: dict[str, Any] = json.loads(proc.stdout)
    ENVELOPE.validate(result)
    assert result["exitCode"] == exit_code
    return result


class SilentNotifier:
    """Drop every wakeup to exercise the log's independent replay path."""

    async def publish(self, task_id: str, seq: int) -> None:
        pass

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        await asyncio.Event().wait()
        yield 0


class RecordingStore(PreviewRuntime):
    def __init__(self) -> None:
        super().__init__()
        self.migrated = False

    def migrate(self) -> None:
        self.migrated = True


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    runtime = RecordingStore()
    app = create_app(
        store=runtime,
        event_log=runtime,
        notifier=SilentNotifier(),
        workspace=tmp_path,
        poll_seconds=0.01,
        policy=PromptApprovalPolicy("allow_unverified_with_ack"),
    )
    assert runtime.migrated
    with TestClient(app) as client:
        yield client
