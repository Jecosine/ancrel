import hashlib
import json
import logging
import runpy
import shutil
import subprocess
import sys
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from ancrel_rsi_evolution.models import (
    BlindTestComparison,
    CandidateEvaluation,
    CandidateNode,
    ModelRequest,
    ModelResponse,
)
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_kernel.errors import ImmutablePathViolationError
from ancrel_rsi_kernel.sandbox import ContainerSandboxRunner
from ancrel_rsi_solver_starter.app import DEFAULT_IMAGE, create_app
from ancrel_rsi_solver_starter.cascade import DisabledJudge, SolverEvaluation
from ancrel_rsi_solver_starter.cli import execute
from ancrel_rsi_solver_starter.experiments import preset_judge
from ancrel_rsi_solver_starter.tiers import DEV, SCHEDULER, WORKSPACE, Execution
from fastapi import FastAPI
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

API = "/api/v1/"
EXAMPLE = Path(__file__).resolve().parents[5] / "examples/be.rsi-solver-starter"
Body = dict[str, Any]
HUMAN = {"X-Actor": "reviewer", "Authorization": "Bearer reviewer"}


@pytest.fixture
def runtime(tmp_path: Path) -> Path:
    folder = tmp_path / "oci"
    folder.mkdir()
    binary = folder / "docker"
    binary.write_text(
        f"#!{sys.executable}\n" + Path(__file__).with_name("oci_fixture.py").read_text()
    )
    binary.chmod(0o755)
    (folder / "mode").write_text("schedule")
    return binary


def commands(runtime: Path) -> list[list[str]]:
    log = runtime.parent / "calls.jsonl"
    return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []


@pytest.fixture
def sealed_dir(tmp_path: Path) -> Iterator[Path]:
    directory = tmp_path / "sealed"
    shutil.copytree(EXAMPLE / "sealed_benchmarks", directory)
    for path in directory.iterdir():
        path.chmod(0o444)
    directory.chmod(0o555)
    try:
        yield directory
    finally:
        directory.chmod(0o700)


def host(
    root: Path,
    runtime: Path,
    sealed_dir: Path | None = None,
    *,
    scope_workspace: Path = WORKSPACE,
    comparison_observations: Path | None = None,
) -> FastAPI:
    judge = (lambda key, seed: preset_judge(root, sealed_dir, key, seed)) if sealed_dir else None
    return create_app(
        root=root,
        runtime_binary=str(runtime),
        sealed=judge,
        reviewer_token="reviewer",
        scope_workspace=scope_workspace,
        comparison_observations=comparison_observations,
    )


def patch_body(draft: Body, updates: Body) -> Body:
    return {
        "base_revision": draft["base_revision"],
        "expected_draft_revision": draft["draft_revision"],
        "bundle": {**draft["bundle"], **updates},
    }


def cli(client: TestClient, words: list[str], body: Body) -> Body:
    return execute([*words, "--url", "http://testserver", "--body", json.dumps(body)], client)


def test_f9_rejected_updates_are_atomic_before_launch(tmp_path: Path, runtime: Path) -> None:
    workspace = tmp_path / "solver"
    shutil.copytree(WORKSPACE, workspace)
    with TestClient(host(tmp_path / "host", runtime, scope_workspace=workspace)) as c:
        d = c.post(API + "drafts").json()
        path = API + "drafts/" + d["draft_id"]
        for change in (
            {"solver/verifier/feasibility.py": "# changed"},
            {"benchmarks/dev/cases.jsonl": "{}"},
            {"solver/heuristics/../verifier/feasibility.py": "# changed"},
            {SCHEDULER: "import subprocess\n"},
            {SCHEDULER: "def solve(case, seed):\n    return eval('1')\n"},
        ):
            body = patch_body(d, change)
            rejected = c.patch(path, json=body)
            assert (rejected.status_code, rejected.json()["code"]) == (
                409,
                "IMMUTABLE_PATH_VIOLATION",
            )
            err = cli(c, ["draft", "patch", d["draft_id"]], body)
            assert (err["exitCode"], err["error"]["code"]) == (1, "IMMUTABLE_PATH_VIOLATION")
        alias = workspace / "solver/heuristics/link.py"
        alias.symlink_to(workspace / "solver/verifier/feasibility.py")
        body = patch_body(d, {"solver/heuristics/link.py": "# changed"})
        rejected = c.patch(path, json=body)
        assert cli(c, ["draft", "patch", d["draft_id"]], body)["exitCode"] == 1
        assert rejected.status_code == 409 and rejected.json()["code"] == "IMMUTABLE_PATH_VIOLATION"
        alias.unlink()
        assert c.get(path).json() == d
        assert not [cmd for cmd in commands(runtime) if cmd[0] == "run"]


def test_f10_real_cascade_stops_at_first_counterexample(tmp_path: Path, runtime: Path) -> None:
    with TestClient(host(tmp_path / "host", runtime)) as c:
        d = c.post(API + "drafts").json()
        source = (
            'SEARCH_FAMILY = "greedy"\n'
            "def solve(case, seed):\n"
            '    return [[i, 0, 0] for i in range(len(case["jobs"]))]\n'
        )
        assert (
            c.patch(
                API + "drafts/" + d["draft_id"], json=patch_body(d, {SCHEDULER: source})
            ).status_code
            == 200
        )
        report = c.post(API + "evals", json={"draft_id": d["draft_id"]}).json()
        assert report["eval_run"]["verdict"] == "failed"
        zero, one, two = report["tier_outcomes"]
        trace = zero["counterexamples"][0]
        assert (
            trace["invariant_name"] == "capacity"
            and trace["details"]["usage"] > trace["details"]["capacity"]
        )
        assert all(t["verdict"] == "not_evaluated" and t["short_circuited"] for t in (one, two))
        assert [a[-1] for a in commands(runtime) if a[:1] == ["exec"] and a[2] == "python"] == [
            "3",
            "3",
        ]
        preview = c.post(
            API + "releases/preview",
            json={"draft_id": d["draft_id"], "eval_run_id": report["eval_run"]["eval_run_id"]},
        ).json()
        rejected = c.post(
            API + "releases/publish",
            headers=HUMAN,
            json={"preview_id": preview["preview_id"], "reason": "capacity check"},
        )
        assert (
            rejected.status_code == 409 and rejected.json()["code"] == "UNVERIFIED_RELEASE_BLOCKED"
        )


def test_f10_sealed_winner_must_repeat_invariants(
    tmp_path: Path, runtime: Path, sealed_dir: Path
) -> None:
    root = tmp_path / "host"
    with TestClient(host(root, runtime, sealed_dir)) as c:
        experiment = c.post(API + "experiments", json={"max_generations": 0}).json()
        key = experiment["experiment_id"]
        draft = c.post(API + "drafts", json={"experiment_id": key}).json()
        judge = preset_judge(root, sealed_dir, key, experiment["seed"])
        previous = len(commands(runtime))
        (runtime.parent / "mode").write_text("reorder")
        report = c.post(
            API + "evals",
            json={
                "draft_id": draft["draft_id"],
                "tier": "tier2_sealed_holdout",
                "experiment_id": key,
            },
        ).json()
        assert report["eval_run"]["verdict"] == "failed"
        zero, one, two = report["tier_outcomes"]
        assert zero["counterexamples"][0]["invariant_name"] == "determinism"
        assert all(t["short_circuited"] and t["verdict"] == "not_evaluated" for t in (one, two))
        assert [
            a[-1] for a in commands(runtime)[previous:] if a[0] == "exec" and a[2] == "python"
        ] == ["3", "3"]
        assert judge.remaining_queries == judge.max_queries


def test_f12_unavailable_socket_and_cli(tmp_path: Path) -> None:
    with TestClient(
        create_app(root=tmp_path / "host", runtime_socket=str(tmp_path / "absent.sock"))
    ) as c:
        draft = c.post(API + "drafts").json()
        body = {"draft_id": draft["draft_id"]}
        failed = c.post(API + "evals", json=body)
        assert failed.status_code == 503 and failed.json()["retryable"]
        err = cli(c, ["eval", "run"], body)
        assert (err["exitCode"], err["error"]["code"], err["error"]["retryable"]) == (
            1,
            "SANDBOX_CAPABILITY_UNAVAILABLE",
            True,
        )


def test_f12_oci_hardening_and_accounting(tmp_path: Path, runtime: Path) -> None:
    with TestClient(host(tmp_path / "host", runtime)) as c:
        draft = c.post(API + "drafts").json()
        body = {"draft_id": draft["draft_id"]}
        result = c.post(API + "evals", json=body).json()
        costs = result["aggregate_metrics"]["cost_metrics"]
        assert costs["consumed_sandbox_cpu_seconds"] == 4 * 0.375
        assert costs["consumed_wall_clock_seconds"] == sum(
            t["metrics"]["cost_metrics"]["consumed_wall_clock_seconds"]
            for t in result["tier_outcomes"][:2]
        )
        assert costs["consumed_wall_clock_seconds"] > 0
        assert result["aggregate_metrics"]["objectives"][-1]["value"] == 17.0
        launches = [cmd for cmd in commands(runtime) if cmd[0] == "run"]
        assert len(launches) == 4
        for flags in launches:
            assert {
                "--rm",
                "--pull=never",
                "--cgroupns=private",
                "--log-driver=none",
                "--workdir=/workspace",
                "--ulimit=cpu=12:12",
                "--network=none",
                "--read-only",
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges:true",
                "--user",
                "65534:65534",
                "--tmpfs",
                "/tmp:rw,noexec,nosuid,size=64m",
                "--memory=256m",
                "--memory-swap=256m",
                "--pids-limit=64",
                DEFAULT_IMAGE,
                f"{DEV}:/cases:ro",
            } <= set(flags)
            assert any(f.endswith(":/workspace:ro") for f in flags)
            assert 0 < float(next(f[7:] for f in flags if f.startswith("--cpus="))) <= 1
            for name in ("HTTP_PROXY", "HTTPS_PROXY", "FTP_PROXY", "ALL_PROXY", "NO_PROXY"):
                assert {name + "=", name.lower() + "="} <= set(flags)
        for mode, code in (("overflow", 125), ("timeout", 124)):
            (runtime.parent / "mode").write_text(mode)
            failure = c.post(API + "evals", json=body).json()
            tier = failure["tier_outcomes"][0]
            assert tier["counterexamples"][0]["details"]["exit_code"] == code
            assert tier["counterexamples"][0]["details"]["cpu_charged_at_limit"]
            assert tier["metrics"]["cost_metrics"]["consumed_sandbox_cpu_seconds"] == 12
            assert tier["metrics"]["cost_metrics"]["consumed_wall_clock_seconds"] > 0
            assert commands(runtime)[-1][:2] == ["rm", "-f"]


@pytest.mark.asyncio
async def test_native_cascade_scoped_binary(tmp_path: Path, runtime: Path) -> None:
    adapter = runpy.run_path(str(EXAMPLE / "native_cli_wrapper/adapter.py"))
    binary = tmp_path / "invalid-scheduler"
    binary.write_text("#!/bin/sh\necho '[]'\n")
    folder = tmp_path / "artifact"
    node = adapter["prepare"](binary, folder)
    engine = adapter["cascade"](
        folder,
        Execution("production", ContainerSandboxRunner(DEFAULT_IMAGE, runtime_binary=str(runtime))),
        DisabledJudge(),
    )
    result = await engine.evaluate_cascade(node, operation_id="invalid-native")
    assert result.tier_outcomes[0].counterexamples[0].invariant_name == "assignment"
    assert result.tier_outcomes[1].short_circuited
    (folder / "unreviewed").write_text("changed")
    with pytest.raises(ImmutablePathViolationError):
        await engine.evaluate_cascade(node, operation_id="changed-binary")


def test_parameter_search_without_provider(tmp_path: Path, runtime: Path) -> None:
    with TestClient(host(tmp_path / "host", runtime)) as c:
        result = c.post(
            API + "experiments",
            json={
                "strategy": "parameter_tuning",
                "max_llm_tokens": 0,
                "max_cost_usd": 0,
                "max_generations": 1,
                "max_evaluations": 2,
            },
        ).json()
        assert result["status"] == "budget_exhausted"
        assert result["budget_usage"]["consumed_evaluations"] == 2
        assert (
            result["budget_usage"]["consumed_llm_tokens"]
            == result["budget_usage"]["consumed_cost_usd"]
            == 0
        )
        nodes = c.get(API + "experiments/" + result["experiment_id"] + "/archive").json()["nodes"]
        assert any(n["mutation_operator"] == "parameter_tuning" for n in nodes)


def trace_prompts(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, Body]]:
    prompts = []
    generate = OfflineStubProvider.generate

    async def record(self: OfflineStubProvider, request: ModelRequest) -> ModelResponse:
        prompts.append((request.operation_id, json.loads(request.messages[-1].content)))
        return await generate(self, request)

    monkeypatch.setattr(OfflineStubProvider, "generate", record)
    return prompts


def test_f11_sealed_feedback_quota_and_release(
    tmp_path: Path,
    runtime: Path,
    sealed_dir: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    if sandbox_exec := shutil.which("sandbox-exec"):
        location = json.dumps(str(sealed_dir.resolve()))
        profile = f"(version 1)(allow default)(deny file-read* (subpath {location}))"
        probe = subprocess.run(
            [
                sandbox_exec,
                "-p",
                profile,
                sys.executable,
                "-B",
                str(Path(__file__).with_name("sealed_access_probe.py")),
                str(tmp_path / "restricted"),
                str(runtime),
                str(sealed_dir),
            ],
            check=True,
            capture_output=True,
            text=True,
            timeout=35,
        )
        assert "Sealed case access denied during proposal" in probe.stdout
    sentinel = json.loads((sealed_dir / "cases.jsonl").read_text().splitlines()[0])["sentinel"]
    prompts = trace_prompts(monkeypatch)
    caplog.set_level(logging.INFO)
    with TestClient(host(tmp_path / "host", runtime, sealed_dir)) as c:
        observed = []

        def post(path: str, body: Body, *, headers: dict[str, str] | None = None) -> Body:
            response = c.post(API + path, json=body, headers=headers)
            observed.append(response.text)
            assert response.is_success, response.text
            return response.json()

        exp = post("experiments", {"max_generations": 1, "max_evaluations": 2})
        key = exp["experiment_id"]
        assert exp["status"] == "budget_exhausted" and prompts
        d = post("drafts", {"experiment_id": key})
        body = {"draft_id": d["draft_id"], "experiment_id": key, "tier": "tier2_sealed_holdout"}
        for _ in range(4):
            report = post("evals", body)
            third = report["tier_outcomes"][-1]
            assert third["sealed_summary"]["sample_count"] == 8
            assert not third["bottleneck_profile"] and not third["counterexamples"]
        denied = c.post(API + "evals", json=body)
        observed.append(denied.text)
        assert (denied.status_code, denied.json()["code"]) == (409, "HOLDOUT_QUERY_LIMIT_EXCEEDED")
        err = cli(c, ["eval", "run"], body)
        assert (err["exitCode"], err["error"]["code"]) == (1, "HOLDOUT_QUERY_LIMIT_EXCEEDED")
        dev = post("evals", {"draft_id": d["draft_id"]})
        assert dev["tier_outcomes"][1]["bottleneck_profile"]["hotspots"]
        preview = post(
            "releases/preview",
            {"draft_id": d["draft_id"], "eval_run_id": report["eval_run"]["eval_run_id"]},
        )
        release = post(
            "releases/publish",
            {"preview_id": preview["preview_id"], "reason": "Reviewed sealed aggregate"},
            headers=HUMAN,
        )
        assert c.get(API + "scope").json()["accepted_revision"] == release["revision_id"]
        reverted = post(
            "releases/revert",
            {"release_id": release["release_id"], "reason": "Restore original bundle"},
            headers=HUMAN,
        )
        assert c.get(API + "scope").json()["accepted_revision"] == reverted["revision_id"]
        for suffix in ("archive", "grid", "pareto"):
            observed.append(c.get(API + f"experiments/{key}/{suffix}").text)
        stream = c.get(API + f"tasks/{key}/events", headers={"Accept": "text/event-stream"}).text
        assert "event: terminal" in stream
        observed.extend(
            [
                stream,
                caplog.text,
                json.dumps(prompts),
                json.dumps(commands(runtime)),
                json.dumps(err),
            ]
        )
        assert all(sentinel not in item for item in observed)
        for flags in commands(runtime):
            assert all(str(sealed_dir) not in arg for arg in flags)


@pytest.mark.parametrize("evaluations,cpu,wall", [(0, 0, 0), (1, 1, 600), (1, 48, 0)])
def test_f13_cold_baseline_refuses_before_launch(
    tmp_path: Path, runtime: Path, evaluations: int, cpu: int, wall: int
) -> None:
    app = host(tmp_path / "host", runtime)
    with TestClient(app) as client:
        response = client.post(
            API + "experiments",
            json={
                "max_evaluations": evaluations,
                "max_sandbox_cpu_seconds": cpu,
                "max_wall_clock_seconds": wall,
            },
        )
        assert response.is_success
        result = response.json()
        assert result["status"] == "budget_exhausted"
        assert all(value == 0 for value in result["budget_usage"].values())
        checkpoint = app.state.host.experiments.store.load(result["experiment_id"])
        assert checkpoint.budget.operations == ()
        assert checkpoint.experiment.budget_usage.model_dump() == result["budget_usage"]
        assert not any(cmd[0] == "run" for cmd in commands(runtime))


def test_f13_baseline_uses_one_slot_and_reuses_only_matching_receipt(
    tmp_path: Path, runtime: Path
) -> None:
    app = host(tmp_path / "host", runtime)
    with TestClient(app) as client:
        result = client.post(API + "experiments", json={"max_evaluations": 1}).json()
        checkpoint = app.state.host.experiments.store.load(result["experiment_id"])
        (op,) = checkpoint.budget.operations
        assert op.operation_id.endswith("/baseline")
        assert op.actual.consumed_evaluations == 1
        assert op.actual.consumed_sandbox_cpu_seconds == 1.5
        assert op.reserved.consumed_sandbox_cpu_seconds == 48
        assert checkpoint.experiment.budget_usage == op.actual
        for seed, expected in [(17, "passed"), (18, "not_evaluated")]:
            next_run = client.post(
                API + "experiments", json={"seed": seed, "max_evaluations": 0}
            ).json()
            saved = app.state.host.experiments.store.load(next_run["experiment_id"])
            assert saved.nodes[0].verdict == expected
            assert saved.budget.operations == ()
        assert sum(cmd[0] == "run" for cmd in commands(runtime)) == 4


def test_f13_checkpoint_resume_after_process_exit(
    tmp_path: Path, runtime: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = tmp_path / "host"
    crash = subprocess.run(
        [
            sys.executable,
            "-B",
            str(Path(__file__).with_name("checkpoint_crash.py")),
            str(root),
            str(runtime),
        ],
        timeout=50,
        capture_output=True,
        text=True,
    )
    assert crash.returncode == 72, crash.stderr
    key = (root / "task-id").read_text()
    completed = (root / "operations").read_text().splitlines()
    assert len(completed) == 5  # Frozen incumbent and two proposal/evaluation pairs.
    later = []
    generate, evaluate = OfflineStubProvider.generate, SolverEvaluation.evaluate

    async def proposal(self: OfflineStubProvider, request: ModelRequest) -> ModelResponse:
        later.append(request.operation_id)
        return await generate(self, request)

    async def evaluation(
        self: SolverEvaluation, candidate: CandidateNode, *, operation_id: str
    ) -> CandidateEvaluation:
        later.append(operation_id)
        return await evaluate(self, candidate, operation_id=operation_id)

    monkeypatch.setattr(OfflineStubProvider, "generate", proposal)
    monkeypatch.setattr(SolverEvaluation, "evaluate", evaluation)
    app = host(root, runtime)
    service = app.state.host.experiments
    before = service.store.load(key)
    assert before.experiment.status == "running" and before.next_operation_id is None
    leases = service.tasks.recover_expired_leases(datetime.now(UTC) + timedelta(minutes=2))
    assert len(leases) == 1
    with TestClient(app) as c:
        deadline = time.monotonic() + 35
        while time.monotonic() < deadline:
            status = c.get(API + "experiments/" + key).json()
            if status["status"] != "running":
                break
            time.sleep(0.05)
        assert status["status"] == "budget_exhausted", status
        check = service.store.load(key)
        assert check.experiment.budget_usage.fits(check.experiment.budget_limits)
        assert check.experiment.budget_usage.consumed_evaluations == 4
        assert len(later) == 2 and set(completed).isdisjoint(later)
        assert [r.operation_id for r in check.budget.operations] == completed + later
        assert check.budget.operations[:5] == before.budget.operations
        assert all(r.actual for r in check.budget.operations)
        assert check.experiment.budget_usage.consumed_sandbox_cpu_seconds == 4 * 4 * 0.375
        grid = c.get(API + f"experiments/{key}/grid").json()
        assert before.experiment.archive_snapshot.cells.keys() <= grid["cells"].keys()
        assert c.get(API + f"experiments/{key}/pareto").json()["frontier_ids"]


@pytest.mark.parametrize("recorded", [False, True], ids=["cold", "recorded"])
def test_f14_independent_four_arm_comparisons(
    tmp_path: Path, runtime: Path, sealed_dir: Path, monkeypatch: pytest.MonkeyPatch, recorded: bool
) -> None:
    prompts = trace_prompts(monkeypatch)
    schema_dir = EXAMPLE.parents[1] / "schemas"
    schemas = [json.loads(p.read_text()) for p in schema_dir.glob("*.json")]
    registry = Registry().with_resources(
        (s["$id"], Resource.from_contents(s)) for s in schemas if "$id" in s
    )
    schema = json.loads((schema_dir / "rsi-evolution.v1.json").read_text())
    validator = Draft202012Validator(schema, registry=registry)
    outputs = []
    launch_counts = []
    for label in ("cold-first", "cold-second"):
        before_launches = sum(cmd[0] == "run" for cmd in commands(runtime))
        assert not (tmp_path / label).exists()
        recording = tmp_path / (label + ".sqlite3") if recorded else None
        if recording and label == "cold-second":
            shutil.copyfile(tmp_path / "cold-first.sqlite3", recording)
        with TestClient(
            host(tmp_path / label, runtime, sealed_dir, comparison_observations=recording)
        ) as c:
            response = c.post(
                API + "experiments/compare",
                json={"max_generations": 1, "max_evaluations": 1, "seed": 19},
            )
            assert response.is_success, response.text
            result = response.json()
            validator.validate(result)
            comparison = BlindTestComparison.model_validate_json(response.content)
            assert all(a.consumed_budget.fits(comparison.budget_limits) for a in comparison.arms)
            assert [a["arm_id"] for a in result["arms"]] == [
                "incumbent",
                "single_shot",
                "best_of_n",
                "reflective_evolution",
            ]
            assert all(a["sealed_holdout"]["sample_count"] == 8 for a in result["arms"])
            outputs.append(response.content)
        launch_counts.append(sum(cmd[0] == "run" for cmd in commands(runtime)) - before_launches)
    assert launch_counts == [
        16,
        16,
    ]  # Incumbent and three independently evaluated mutations per study.
    assert outputs[0] == outputs[1]
    first, second = map(json.loads, outputs)
    assert first["recommendation"] == second["recommendation"]
    assert [a["sealed_holdout"]["comparisons"] for a in first["arms"]] == [
        a["sealed_holdout"]["comparisons"] for a in second["arms"]
    ]
    assert hashlib.sha256(outputs[0]).digest() == hashlib.sha256(outputs[1]).digest()
    print(
        "F14",
        len(outputs[0]),
        hashlib.sha256(outputs[0]).hexdigest(),
        first["recommendation"],
        [a["sealed_holdout"]["comparisons"] for a in first["arms"]],
    )
    assert len(prompts) == 6
    for op, evidence in prompts:
        if "/reflective_evolution/" in op:
            assert evidence["hotspots"] and evidence["examples"][0]["tiers"]
        else:
            assert not any(evidence[k] for k in ("feedback", "counterexamples", "hotspots"))
            assert len(evidence["examples"]) == 1
            parent = evidence["examples"][0]
            assert not parent["tiers"] and parent["metrics"] is None and not parent["feedback"]
