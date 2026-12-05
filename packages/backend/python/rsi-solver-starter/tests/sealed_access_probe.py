"""Run a full search with the host identity barred from the sealed directory."""

import sys
from pathlib import Path
from random import Random

from ancrel_rsi_evolution.models import ModelRequest
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_solver_starter.app import create_app
from ancrel_task_runtime.models import JsonObject
from fastapi.testclient import TestClient

if __name__ == "__main__":
    root, runtime, directory = map(Path, sys.argv[1:])
    app = create_app(root=root, runtime_binary=str(runtime))
    service = app.state.host.experiments
    denied = []

    def propose(request: ModelRequest, rng: Random) -> JsonObject:
        try:
            with (directory / "cases.jsonl").open("rb"):
                raise AssertionError("Search identity opened a sealed case")
        except PermissionError:
            denied.append(request.operation_id)
        return service.offline(request, rng)

    service.provider = OfflineStubProvider(17, script=propose)
    with TestClient(app) as client:
        run = client.post("/api/v1/experiments", json={"max_generations": 1, "max_evaluations": 1})
        assert run.json()["status"] == "budget_exhausted" and len(denied) == 1
        print("Sealed case access denied during proposal")
