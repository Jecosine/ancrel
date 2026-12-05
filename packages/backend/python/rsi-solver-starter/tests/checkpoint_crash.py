"""Exercise the task runner in a process that dies after committing two generations."""

import os
import sys
from pathlib import Path

from ancrel_rsi_evolution.models import (
    CandidateEvaluation,
    CandidateNode,
    EvolutionCheckpoint,
    ModelRequest,
    ModelResponse,
)
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_solver_starter.app import create_app
from ancrel_rsi_solver_starter.cascade import SolverEvaluation
from fastapi.testclient import TestClient


def instrument(root: Path) -> None:
    def record(key: str) -> None:
        with (root / "operations").open("a") as out:
            print(key, file=out)

    generate = OfflineStubProvider.generate
    evaluate = SolverEvaluation.evaluate

    async def proposal(self: OfflineStubProvider, request: ModelRequest) -> ModelResponse:
        record(request.operation_id)
        return await generate(self, request)

    async def evaluation(
        self: SolverEvaluation, candidate: CandidateNode, *, operation_id: str
    ) -> CandidateEvaluation:
        record(operation_id)
        return await evaluate(self, candidate, operation_id=operation_id)

    OfflineStubProvider.generate = proposal
    SolverEvaluation.evaluate = evaluation


if __name__ == "__main__":
    root = Path(sys.argv[1])
    app = create_app(root=root, runtime_binary=sys.argv[2])
    instrument(root)
    store = app.state.host.experiments.store
    save = store.save

    def crash(step: EvolutionCheckpoint, *, fence_token: int) -> None:
        save(step, fence_token=fence_token)
        if (
            step.next_operation_id is None
            and step.experiment.budget_usage.consumed_evaluations == 3
        ):
            (root / "task-id").write_text(step.experiment.task_id)
            os._exit(72)

    store.save = crash
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/experiments", json={"max_generations": 4, "max_evaluations": 4}
        )
        raise AssertionError(response.text)
