import json
import shutil
import sqlite3
from collections import Counter
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from random import Random

import httpx
import pytest
from ancrel_rsi_evolution.budget import total
from ancrel_rsi_evolution.loop import SQLiteExperimentStore
from ancrel_rsi_evolution.models import BlindTestComparison, ModelRequest
from ancrel_rsi_evolution.providers import OfflineStubProvider, OpenAICompatibleProvider
from ancrel_rsi_studio_template.adapters.ontology import initial_bundle
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.search_model import offline_edit
from ancrel_task_runtime.models import JsonObject
from fastapi.testclient import TestClient
from pydantic import SecretStr

from test_support import schema_validator, sealed_example

from .conftest import installed_cli
from .test_durable_host import invoke, network_host

BENCHMARK = (
    "experiment",
    "compare",
    "--seed",
    "42",
    "--max-evaluations",
    "6",
    "--max-generations",
    "6",
)


@pytest.fixture
def sealed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    with sealed_example("be.rsi-studio-template/sealed_holdout", tmp_path / "sealed") as directory:
        monkeypatch.setenv("PROMPT_STUDIO_SEALED_DIR", str(directory))
        yield directory


@pytest.mark.skipif(shutil.which("sandbox-exec") is None, reason="Darwin OS sandbox probe")
def test_f11_restricted_model_process_cannot_open_window(tmp_path: Path, sealed: Path) -> None:
    profile = f"(version 1)(allow default)(deny file-read* (subpath {json.dumps(str(sealed))}))"
    with network_host(tmp_path, mode="probe-seal", prefix=("sandbox-exec", "-p", profile)) as (
        client,
        _,
    ):
        result = invoke(client, "experiment", "run", "--max-evaluations", "2")
        assert result["data"]["status"] == "budget_exhausted"
    assert (tmp_path / "calls.log").read_text().splitlines() == ["access denied"] * 2


def test_f11_f14_real_http_blind_search(
    tmp_path: Path,
    sealed: Path,
    capfd: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> None:
    marker = json.loads((sealed / "manifest.json").read_bytes())["sentinel"]
    assert marker in (sealed / "cases.jsonl").read_text()
    copies = []
    for replicate in ("first", "second"):
        root = tmp_path / replicate
        root.mkdir()
        with network_host(root) as (client, _):
            url = str(client.base_url)
            envelope = installed_cli(*BENCHMARK, "--url", url, exit_code=0)
            data = envelope["data"]
            schema_validator("rsi-evolution.v1.json").validate(data)
            comparison = BlindTestComparison.model_validate_json(json.dumps(data))
            copies.append(comparison.model_dump_json().encode())
            for arm in comparison.arms:
                study = f"prompt-study/{comparison.comparison_id}/{arm.arm_id}"
                status = installed_cli("experiment", "status", study, "--url", url, exit_code=0)[
                    "data"
                ]
                assert status["budget_limits"] == comparison.budget_limits.model_dump()
                assert status["budget_usage"] == arm.consumed_budget.model_dump()
                assert arm.consumed_budget.fits(comparison.budget_limits)
                assert arm.sealed_holdout.sample_count == 36
                assert arm.sealed_holdout.verdict == "passed"
                archive = installed_cli("experiment", "archive", study, "--url", url, exit_code=0)[
                    "data"
                ]
                assert arm.winner_candidate_id in archive["archive_snapshot"]["frontier_ids"]
                # All dev feedback and tier diagnostics are retained in the archived nodes.
                assert marker not in json.dumps(
                    [archive, status, arm.sealed_holdout.model_dump(mode="json")]
                )
            assert comparison.recommendation in {
                "promote_reflective",
                "keep_cheaper_baseline",
                "inconclusive_need_more_samples",
            }
            excess = client.post(
                "/api/v1/experiments/compare",
                json={"seed": 42, "max_generations": 6, "max_evaluations": 6},
            )
            assert (
                excess.status_code == 409
                and excess.json()["code"] == "HOLDOUT_QUERY_LIMIT_EXCEEDED"
            )
            assert (
                installed_cli(*BENCHMARK, "--url", url, exit_code=1)["error"]["code"]
                == excess.json()["code"]
            )
            run = installed_cli(
                "experiment", "run", "--max-evaluations", "2", "--url", url, exit_code=0
            )["data"]
            response = client.get(
                f"/api/v1/tasks/{run['task_id']}/events", headers={"Accept": "text/event-stream"}
            )
            assert "event: progress" in response.text and "event: terminal" in response.text
            assert marker not in response.text + json.dumps(run)
        with closing(sqlite3.connect(root / "data/kernel.sqlite3")) as db:
            audit = [row[0] for row in db.execute("SELECT record FROM audit")]
            assert audit and all(marker not in row for row in audit)
    assert copies[0] == copies[1]
    output = capfd.readouterr()
    assert marker not in caplog.text + output.out + output.err


def test_optional_gateway_hook_uses_secret_provider(tmp_path: Path) -> None:
    class Secrets:
        def resolve(self, name: str) -> SecretStr:
            assert name == "gateway-test-key"
            return SecretStr("fixture-token")

    calls = []

    def gateway(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer fixture-token"
        calls.append(request.headers["Idempotency-Key"])
        content = json.dumps({"rationale": "Keep format", "full_payload": initial_bundle()})
        return httpx.Response(
            200,
            json={
                "model": "fixture-model",
                "choices": [{"message": {"content": content}}],
                "usage": {"prompt_tokens": 125, "completion_tokens": 80},
            },
        )

    provider = OpenAICompatibleProvider(
        base_url="https://fixture.invalid/v1",
        model_name="fixture-model",
        secret_provider=Secrets(),
        api_key_ref="gateway-test-key",
        receipt_path=tmp_path / "receipts.sqlite",
        input_usd_per_million=1,
        output_usd_per_million=2,
        transport=httpx.MockTransport(gateway),
    )
    with TestClient(create_app(workspace=tmp_path, model_provider=provider)) as client:
        result = invoke(client, "experiment", "run", "--max-evaluations", "1")
        assert result["data"]["budget_usage"]["consumed_llm_tokens"] == 205
        assert len(calls) == 1 and calls[0].endswith("/mutate")


def test_blind_provider_receives_no_evaluation_evidence(tmp_path: Path, sealed: Path) -> None:
    observed: dict[str, list[dict[str, object]]] = {}

    def inspect_request(request: ModelRequest, rng: Random) -> JsonObject:
        messages = json.loads(request.messages[-1].content)
        arm = request.operation_id.split("/")[-3]
        observed.setdefault(arm, []).append(messages)
        return offline_edit(request, rng)

    provider = OfflineStubProvider(42, script=inspect_request)
    with TestClient(
        create_app(workspace=tmp_path, model_provider=provider, sealed_dir=sealed)
    ) as client:
        assert invoke(client, *BENCHMARK)["ok"]
    for arm in ("single_shot", "best_of_n"):
        for message in observed[arm]:
            assert message["feedback"] == "" and message["generation"] == 0
            assert len(message["examples"]) == 1
            example = message["examples"][0]
            assert example["feedback"] is example["metrics"] is None and not example["tiers"]
    assert (
        observed["single_shot"][0]
        == observed["best_of_n"][0]
        == observed["reflective_evolution"][0]
    )
    assert any("missing" in str(msg["feedback"]) for msg in observed["reflective_evolution"][1:])


def test_f13_kill_and_resume_same_experiment(tmp_path: Path) -> None:
    args = (
        "experiment",
        "run",
        "--seed",
        "42",
        "--max-evaluations",
        "4",
        "--idempotency-key",
        "resume",
    )
    with network_host(tmp_path, mode="experiment-crash") as (client, proc):
        assert invoke(client, *args)["error"]["code"] == "UNAVAILABLE"
        assert proc.wait(timeout=5) == 72
    calls = (tmp_path / "calls.log").read_text().splitlines()
    assert calls[0] == "incumbent-dev" and len(calls) == len(set(calls)) == 5
    eid = calls[1].split("/")[0]
    store = SQLiteExperimentStore(tmp_path / "data/experiments.sqlite3")
    before = store.load(eid)
    assert before and before.experiment.status == "running"
    assert before.experiment.budget_usage.consumed_evaluations == 2
    with network_host(tmp_path, mode="experiment-resume") as (client, _):
        resumed = invoke(client, *args)["data"]
        assert resumed["experiment_id"] == eid and resumed["status"] == "budget_exhausted"
        assert invoke(client, "experiment", "status", eid)["data"] == resumed
        archive = invoke(client, "experiment", "archive", eid)["data"]
        assert resumed["best_candidate_id"] in archive["archive_snapshot"]["frontier_ids"]
    after = store.load(eid)
    assert after and after.experiment.budget_usage.fits(after.experiment.budget_limits)
    assert after.experiment.budget_usage.consumed_evaluations == 4
    actuals = {op.operation_id: op.actual for op in after.budget.operations}
    assert all(actuals[op.operation_id] == op.actual for op in before.budget.operations)
    assert total(*(v for v in actuals.values() if v)) == after.experiment.budget_usage
    assert Counter((tmp_path / "calls.log").read_text().splitlines()) == Counter(
        ["incumbent-dev", *actuals]
    )
