"""Test subprocess with a fault precisely between external replace and DB commit."""

import asyncio
import os
import socket
import sys
from collections.abc import AsyncIterator
from pathlib import Path
from random import Random

import uvicorn
from ancrel_rsi_evolution.models import (
    CandidateEvaluation,
    CandidateNode,
    EvolutionCheckpoint,
    ModelRequest,
    ModelResponse,
)
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_kernel.ports.commit import ApplyResult
from ancrel_rsi_studio_template.adapters.commit import WorkspaceFileCommitAdapter
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.search_model import offline_edit
from ancrel_task_runtime.models import JsonObject


def record(operation: str) -> None:
    with (root / "calls.log").open("a") as stream:
        print(operation, file=stream)


class CountCalls(OfflineStubProvider):
    async def generate(self, request: ModelRequest) -> ModelResponse:
        record(request.operation_id)
        return await super().generate(request)


def probe_seal(request: ModelRequest, rng: Random) -> JsonObject:
    try:
        fd = os.open(Path(os.environ["PROMPT_STUDIO_SEALED_DIR"]) / "cases.jsonl", os.O_RDONLY)
    except PermissionError:
        record("access denied")
        return offline_edit(request, rng)
    os.close(fd)
    raise AssertionError("Restricted mutator obtained a sealed file descriptor")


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
    mode = sys.argv[3]
    search_fault = mode in ("experiment-crash", "experiment-resume")
    app = create_app(
        workspace=root,
        notifier=DroppedSignals() if sys.argv[3] == "drop" else None,
        commit_adapter=CrashAfterReplace(root) if sys.argv[3] == "crash" else None,
        lease_seconds=1 if search_fault else 30,
        model_provider=(
            CountCalls(42, script=offline_edit)
            if search_fault
            else OfflineStubProvider(42, script=probe_seal)
            if mode == "probe-seal"
            else None
        ),
    )
    if search_fault:
        live = app.state.studio.experiments
        evaluate = live.dev.evaluate

        async def counted(node: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
            record(operation_id)
            return await evaluate(node, operation_id=operation_id)

        live.dev.evaluate = counted
        if mode == "experiment-crash":
            save = live.checkpoints.save

            def crash_after_second(step: EvolutionCheckpoint, *, fence_token: int) -> None:
                save(step, fence_token=fence_token)
                if (
                    step.next_operation_id is None
                    and step.experiment.budget_usage.consumed_evaluations == 2
                ):
                    os._exit(72)

            live.checkpoints.save = crash_after_second
    with socket.socket(fileno=int(sys.argv[1])) as listener:
        uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="error")).run(
            sockets=[listener]
        )
