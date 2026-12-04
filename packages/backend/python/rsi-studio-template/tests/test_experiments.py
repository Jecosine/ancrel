import json
from pathlib import Path
from typing import Any

import pytest
from ancrel_rsi_evolution.errors import BudgetExhaustedError
from ancrel_rsi_evolution.models import (
    BlindTestComparison,
    BudgetSnapshot,
    CandidateNode,
    EvolutionCheckpoint,
    Experiment,
)
from ancrel_rsi_evolution.ports import ExperimentStore
from ancrel_rsi_kernel.models import CommandContext
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.experiments import CompareOptions, ExperimentService, RunOptions
from ancrel_rsi_studio_template.preview_kernel import SCOPE
from ancrel_rsi_studio_template.preview_runtime import PreviewRuntime
from fastapi.testclient import TestClient

from .conftest import ROOT, installed_cli
from .test_durable_host import invoke, network_host


def vectors(prefix: str) -> list[dict[str, Any]]:
    path = next((ROOT / "schemas/golden-vectors/rsi-v1").glob(prefix + "-*.json"))
    return json.loads(path.read_bytes())["records"]


class FixtureService:
    """Only exercises the transport with previously frozen wire examples."""

    def __init__(self) -> None:
        _, _, _, node, _, status = vectors("09")
        self.experiment = Experiment.model_validate_json(json.dumps({**status, "scope_id": SCOPE}))
        self.comparison = BlindTestComparison.model_validate_json(json.dumps(vectors("12")[0]))
        self.node = CandidateNode.model_validate_json(json.dumps(node))
        self.runs: list[RunOptions] = []
        self.compares: list[CompareOptions] = []

    @property
    def store(self) -> ExperimentStore:
        return self

    def load(self, experiment_id: str) -> EvolutionCheckpoint | None:
        if experiment_id != self.experiment.experiment_id:
            return None
        return EvolutionCheckpoint(
            experiment=self.experiment,
            nodes=(self.node,),
            budget=BudgetSnapshot(
                experiment_id=experiment_id, operations=(), limits=self.experiment.budget_limits
            ),
            next_operation_id=None,
        )

    def save(self, checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        raise AssertionError("Status and archive must only read checkpoints")

    async def run(self, ctx: CommandContext, options: RunOptions) -> Experiment:
        self.runs.append(options)
        if options.max_evaluations == 0:
            raise BudgetExhaustedError("Evaluation budget exhausted")
        return self.experiment

    async def compare(self, ctx: CommandContext, options: CompareOptions) -> BlindTestComparison:
        self.compares.append(options)
        return self.comparison


@pytest.mark.parametrize("durable", [False, True])
def test_experiment_commands_over_http(tmp_path: Path, durable: bool) -> None:
    fake = FixtureService()
    service: ExperimentService = fake
    runtime = None if durable else PreviewRuntime()
    app = create_app(
        workspace=tmp_path, experiments=service, store=runtime, event_log=runtime, notifier=runtime
    )
    with TestClient(app) as client:
        base = invoke(client, "scope")["data"]["scopes"][0]["accepted_revision"]
        run_args = [
            "experiment",
            "run",
            "--seed",
            "73",
            "--strategy",
            "reflective",
            "--no-wait",
            "--max-cost-usd",
            "0.05",
            "--if-match",
            base,
            "--idempotency-key",
            "start",
        ]
        result = invoke(client, *run_args)
        assert result["exitCode"] == 0 and len(fake.runs) == 1
        assert invoke(client, *run_args) == result and len(fake.runs) == 1
        assert fake.runs[0].base_revision == base and fake.runs[0].wait is False
        assert fake.runs[0].limits().max_cost_usd == 0.05 and fake.runs[0].seed == 73
        assert invoke(client, *run_args, "--seed", "74")["error"]["code"] == "IDEMPOTENCY_MISMATCH"
        eid = result["data"]["experiment_id"]
        assert invoke(client, "experiment", "status", eid)["data"] == result["data"]
        archive = invoke(client, "experiment", "archive", eid)["data"]
        assert archive["nodes"] == [fake.node.model_dump(mode="json")]
        assert archive["archive_snapshot"] == result["data"]["archive_snapshot"]
        comparison = invoke(
            client,
            "experiment",
            "compare",
            "--arms",
            "incumbent,single_shot,best_of_n,reflective",
            "--seed",
            "73",
        )
        assert comparison["data"] == fake.comparison.model_dump(mode="json")
        assert fake.compares[0].arms[-1] == "reflective_evolution"
        assert fake.compares[0].base_revision == base
        for args, code, exit_code in [
            (["run", "--max-evaluations", "0"], "BUDGET_EXHAUSTED", 1),
            (["compare", "--arms", "incumbent,incumbent"], "VALIDATION_ERROR", 2),
            (["run", "--max-cost-usd", "-1"], "VALIDATION_ERROR", 2),
            (["run", "--if-match", "stale"], "REVISION_CONFLICT", 1),
            (["status", "missing"], "TASK_NOT_FOUND", 1),
            (["archive"], "USAGE", 2),
        ]:
            failure = invoke(client, "experiment", *args)
            assert (failure["error"]["code"], failure["exitCode"]) == (code, exit_code)
        denied = client.get(f"/api/v1/experiments/{eid}/archive", headers={"X-Scope": "other"})
        assert denied.status_code == 403
        fake.experiment = fake.experiment.model_copy(update={"scope_id": "another-workspace"})
        assert client.get(f"/api/v1/experiments/{eid}").status_code == 404


def test_unconfigured_volatile_profile(tmp_path: Path) -> None:
    runtime = PreviewRuntime()
    with TestClient(
        create_app(workspace=tmp_path, store=runtime, event_log=runtime, notifier=runtime)
    ) as client:
        for method, path in [
            ("POST", ""),
            ("POST", "/compare"),
            ("GET", "/id"),
            ("GET", "/id/archive"),
        ]:
            response = client.request(
                method, "/api/v1/experiments" + path, json={} if method == "POST" else None
            )
            assert response.status_code == 503 and response.json()["code"] == "UNAVAILABLE"
        bad = invoke(client, "experiment", "run")
        assert bad["error"]["code"] == "UNAVAILABLE"
        for _ in range(2):
            unavailable = client.post(
                "/api/v1/experiments", json={}, headers={"Idempotency-Key": "later"}
            )
            assert unavailable.status_code == 503 and unavailable.json()["code"] == "UNAVAILABLE"
        assert installed_cli("experiment", "status", exit_code=2)["error"]["code"] == "USAGE"


def test_cli_has_zero_sqlite3_imports(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Install the import guard only in the client process, after the server is running.
    with network_host(tmp_path) as (client, _):
        (tmp_path / "sitecustomize.py").write_text(
            "import sys\n"
            "def forbid_storage(event, args):\n"
            "    if event == 'import' and args[0] in ('sqlite3', '_sqlite3'):\n"
            "        raise AssertionError('HTTP CLI imported SQLite')\n"
            "sys.addaudithook(forbid_storage)\n"
        )
        monkeypatch.setenv("PYTHONPATH", str(tmp_path))
        url = str(client.base_url)
        assert installed_cli("scope", "--url", url, exit_code=0)["ok"]
        result = installed_cli(
            "experiment", "run", "--no-wait", "--max-evaluations", "1", "--url", url, exit_code=0
        )
        assert result["data"]["task_id"]
