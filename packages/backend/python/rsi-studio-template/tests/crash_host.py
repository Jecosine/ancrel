"""Test subprocess with a fault precisely between external replace and DB commit."""

import asyncio
import os
import socket
import sys
from collections.abc import AsyncIterator
from pathlib import Path

import uvicorn
from ancrel_rsi_kernel.ports.commit import ApplyResult
from ancrel_rsi_studio_template.adapters.commit import WorkspaceFileCommitAdapter
from ancrel_rsi_studio_template.app import create_app


class DroppedSignals:
    """The SSE reader loses every advisory wakeup and must tail the durable log."""

    async def publish(self, task_id: str, seq: int) -> None:
        pass

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        await asyncio.Event().wait()
        yield 0


class CrashAfterReplace(WorkspaceFileCommitAdapter):
    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        super().apply_conditional(uri, expected_digest, payload)
        os._exit(71)


if __name__ == "__main__":
    root = Path(sys.argv[2])
    app = create_app(
        workspace=root,
        notifier=DroppedSignals() if sys.argv[3] == "drop" else None,
        commit_adapter=CrashAfterReplace(root) if sys.argv[3] == "crash" else None,
    )
    with socket.socket(fileno=int(sys.argv[1])) as listener:
        uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="error")).run(
            sockets=[listener]
        )
