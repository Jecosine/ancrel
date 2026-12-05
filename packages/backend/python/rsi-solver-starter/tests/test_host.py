import json
import shutil
from pathlib import Path

import pytest
from ancrel_rsi_evolution.archive import LineageParetoArchive
from ancrel_rsi_evolution.models import (
    ArchiveSnapshot,
    ArmId,
    CascadeConfig,
    EvolutionCheckpoint,
    ExperimentRunSummary,
    HoldoutResult,
    MapElitesConfig,
    ObjectiveAxis,
    ScopedDiffResult,
)
from ancrel_rsi_evolution.ports import DevelopmentTier, SealedHoldoutEvaluator
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_kernel.ports.sandbox import SandboxCapability, SandboxExecutionSpec, SandboxResult
from ancrel_rsi_solver_starter.app import create_app
from ancrel_rsi_solver_starter.cascade import SolverEvaluation
from ancrel_rsi_solver_starter.experiments import GRID
from ancrel_rsi_solver_starter.solver_workspace.solver.heuristics.scheduler import solve
from ancrel_rsi_solver_starter.tiers import DEV, PRODUCTION, SCHEDULER
from ancrel_rsi_solver_starter.workspace import PresetOntology
from ancrel_task_runtime.models import JsonObject
from fastapi.testclient import TestClient

API = "/api/v1/"
EXAMPLE = Path(__file__).resolve().parents[5] / "examples/be.rsi-solver-starter"


class Runner:
    def __init__(self, healthy: bool = True, veto: bool = False) -> None:
        self.healthy, self.veto = healthy, veto
        self.calls: list[SandboxExecutionSpec] = []

    def declared_capabilities(self) -> SandboxCapability:
        return PRODUCTION.model_copy(update={"runtime_healthy": self.healthy})

    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        self.calls.append(spec)
        assert spec.requirements == PRODUCTION and spec.case_directory == str(DEV)
        assert spec.argv[2:4] == ["/workspace/runner_entry.py", "/cases/cases.jsonl"]
        cases = [json.loads(s) for s in (DEV / "cases.jsonl").read_text().splitlines()]
        rows = [solve(case, int(spec.argv[-2])) for case in cases[: int(spec.argv[-1])]]
        if self.veto:
            rows[0] = []
        return SandboxResult(
            exit_code=0,
            stdout=json.dumps(
                {
                    "answers": rows,
                    "search_family": "greedy",
                    "solve_ms": 1.5,
                    "cpu": 999.0,
                    "memory_mb": 1,
                    "hotspots": [],
                }
            ),
            stderr="",
            wall_seconds=0.1,
            cpu_seconds=0.04,
            peak_memory_mb=20,
        )


class Judge:
    max_queries = remaining_queries = 4

    async def evaluate_holdout(
        self,
        candidate_digest: str,
        artifact_uri: str,
        incumbent_digest: str,
        holdout_window_id: str,
        *,
        reference_digests: tuple[str, ...] = (),
    ) -> HoldoutResult:
        return HoldoutResult(
            candidate_digest=candidate_digest,
            holdout_window_id=holdout_window_id,
            verdict="passed",
            sample_count=8,
            objectives=(ObjectiveAxis(name="optimality_gap", value=0.1, direction="minimize"),),
            comparisons=(),
        )


class Ontology(PresetOntology):
    def inspect_diff(self, base: JsonObject, candidate: JsonObject) -> ScopedDiffResult:
        self.validate(candidate)
        return ScopedDiffResult(
            changed_paths=(SCHEDULER,) if base != candidate else (),
            patch=self.compute_diff(base, candidate),
        )


class Cascade(SolverEvaluation):
    @classmethod
    def from_config(
        cls,
        config: CascadeConfig,
        *,
        tier0: DevelopmentTier,
        tier1: DevelopmentTier,
        sealed: SealedHoldoutEvaluator,
    ) -> "Cascade":
        assert config.tiers[0].tier == "tier0_invariants"
        return cls(tier0, tier1, local=False, sealed=sealed, cascade=None)

    evaluate_cascade = SolverEvaluation.report


class Archive(LineageParetoArchive):
    def snapshot(self) -> ArchiveSnapshot:
        return super().snapshot().model_copy(update={"archive_kind": "map_elites"})

    @classmethod
    def from_config(cls, key: str, config: MapElitesConfig) -> "Archive":
        assert config == GRID
        return cls(key)


class Helper:
    def summarize_arm(self, arm_id: ArmId, checkpoint: EvolutionCheckpoint) -> ExperimentRunSummary:
        exp = checkpoint.experiment
        winner = next(n for n in checkpoint.nodes if n.candidate_id == exp.best_candidate_id)
        return ExperimentRunSummary(
            arm_id=arm_id,
            experiment_id=exp.experiment_id,
            winner_candidate_id=winner.candidate_id,
            winner_digest=winner.artifact_sha256,
            consumed_budget=exp.budget_usage,
        )


@pytest.mark.parametrize("runner", [None, Runner(False)])
def test_production_fails_closed_before_execution(tmp_path: Path, runner: Runner | None) -> None:
    socket = str(tmp_path / "missing.sock") if runner is None else None
    with TestClient(create_app(root=tmp_path, sandbox=runner, runtime_socket=socket)) as client:
        assert client.get(API + "health").json()["ready"] is False
        draft = client.post(API + "drafts", json={}).json()
        for path, body in [
            ("evals", {"draft_id": draft["draft_id"]}),
            ("experiments", {}),
            ("experiments/compare", {}),
        ]:
            response = client.post(API + path, json=body)
            assert (
                response.status_code == 503
                and response.json()["code"] == "SANDBOX_CAPABILITY_UNAVAILABLE"
            )
        assert runner is None or not runner.calls


def test_draft_policy_and_local_release(tmp_path: Path) -> None:
    with TestClient(create_app(root=tmp_path, mode="dev_trusted_local")) as c:
        d = c.post(API + "drafts", json={}).json()
        url = API + "drafts/" + d["draft_id"]
        cas = {"base_revision": d["base_revision"], "expected_draft_revision": 1}
        for path in ("../verifier", "benchmarks/dev/cases.jsonl", "solver/verifier/feasibility.py"):
            bad = c.patch(url, json={**cas, "bundle": {**d["bundle"], path: "replacement"}})
            assert bad.status_code == 409 and bad.json()["code"] == "IMMUTABLE_PATH_VIOLATION"
        assert c.get(url).json()["draft_revision"] == 1
        assert c.patch(url, json={**cas, "search_family": "local_search"}).status_code == 200
        assert c.patch(url, json={**cas, "search_family": "greedy"}).status_code == 409
        assert '+SEARCH_FAMILY = "local_search"' in c.get(url + "/diff").json()["diff"]
        report = c.post(API + "evals", json={"draft_id": d["draft_id"]}).json()
        assert [t["trust_level"] for t in report["tier_outcomes"]] == ["untrusted"] * 3
        assert [t["verdict"] for t in report["tier_outcomes"]] == [
            "passed",
            "passed",
            "not_evaluated",
        ]
        assert report["tier_outcomes"][1]["bottleneck_profile"]["hotspots"]
        preview = c.post(
            API + "releases/preview",
            json={"draft_id": d["draft_id"], "eval_run_id": report["eval_run"]["eval_run_id"]},
        ).json()
        req = {"preview_id": preview["preview_id"], "reason": "reviewed"}
        assert c.post(API + "releases/publish", json=req).status_code == 403
        blocked = c.post(API + "releases/publish", json=req, headers={"X-Actor": "reviewer"})
        assert blocked.status_code == 409 and blocked.json()["code"] == "UNVERIFIED_RELEASE_BLOCKED"


def test_injected_cascade_veto_and_runner_measurements(tmp_path: Path) -> None:
    runner = Runner(veto=True)
    with TestClient(create_app(root=tmp_path, sandbox=runner, cascade_type=Cascade)) as c:
        d = c.post(API + "drafts").json()
        result = c.post(API + "evals", json={"draft_id": d["draft_id"]}).json()
        zero, one, two = result["tier_outcomes"]
        assert zero["counterexamples"][0]["invariant_name"] == "assignment"
        assert one["short_circuited"] and two["short_circuited"] and len(runner.calls) == 2
        assert result["aggregate_metrics"]["cost_metrics"]["consumed_sandbox_cpu_seconds"] == 0.08
        runner.veto = False
        ok = c.post(API + "evals", json={"draft_id": d["draft_id"]}).json()
        costs = ok["aggregate_metrics"]["cost_metrics"]
        assert (
            costs["consumed_wall_clock_seconds"] == 0.4
            and costs["consumed_sandbox_cpu_seconds"] == 0.16
        )
        assert ok["aggregate_metrics"]["objectives"][-1]["value"] == 20


def test_injected_host_sealed_publish_revert_and_sse(tmp_path: Path) -> None:
    with TestClient(
        create_app(
            root=tmp_path,
            sandbox=Runner(),
            ontology=Ontology(),
            helper=Helper(),
            cascade_type=Cascade,
            archive=Archive.from_config,
            provider=OfflineStubProvider(),
            sealed=lambda key, seed: Judge(),
            reviewer_token="test-reviewer",
        )
    ) as c:
        req = {"max_generations": 0, "archive": "map_elites"}
        headers = {"Idempotency-Key": "one-run"}
        run = c.post(API + "experiments", json=req, headers=headers).json()
        key = run["experiment_id"]
        assert c.post(API + "experiments", json=req, headers=headers).json() == run
        assert c.get(API + "experiments/" + key).json()["status"] == "budget_exhausted"
        assert c.get(API + "experiments/" + key + "/archive").json()["archive_kind"] == "map_elites"
        assert c.get(API + "experiments/" + key + "/pareto").json()["frontier_ids"] == ["incumbent"]
        assert c.get(API + "experiments/" + key + "/grid").status_code == 200
        assert (
            c.get(API + "experiments/" + key + "/diff?candidate_id=incumbent").json()["diff"] == ""
        )
        stream = c.get(API + f"tasks/{key}/events", headers={"Accept": "text/event-stream"}).text
        assert "event: terminal" in stream
        d = c.post(API + "drafts", json={"experiment_id": key}).json()
        report = c.post(
            API + "evals",
            json={"draft_id": d["draft_id"], "tier": "tier2_sealed_holdout", "experiment_id": key},
        ).json()
        assert report["tier_outcomes"][-1]["sealed_summary"]["sample_count"] == 8
        preview = c.post(
            API + "releases/preview",
            json={"draft_id": d["draft_id"], "eval_run_id": report["eval_run"]["eval_run_id"]},
        ).json()
        approval = {"preview_id": preview["preview_id"], "reason": "Checked frozen winner"}
        human = {"X-Actor": "reviewer", "Authorization": "Bearer test-reviewer"}
        assert (
            c.post(
                API + "releases/publish", json=approval, headers={"X-Actor": "reviewer"}
            ).status_code
            == 403
        )
        release = c.post(API + "releases/publish", json=approval, headers=human).json()
        assert release["revision_id"] == c.get(API + "scope").json()["accepted_revision"]
        reverted = c.post(
            API + "releases/revert",
            json={"release_id": release["release_id"], "reason": "prior policy"},
            headers=human,
        ).json()
        assert reverted["revision_id"] == c.get(API + "scope").json()["accepted_revision"]


def test_real_sealed_quota_and_aggregate_only(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sealed = tmp_path / "judge"
    shutil.copytree(EXAMPLE / "sealed_benchmarks", sealed)
    sentinel = json.loads((sealed / "cases.jsonl").read_text().splitlines()[0])["sentinel"]
    for p in sealed.iterdir():
        p.chmod(0o444)
    sealed.chmod(0o555)
    monkeypatch.setenv("SOLVER_SEALED_DIR", str(sealed))
    try:
        with TestClient(create_app(root=tmp_path / "search", mode="dev_trusted_local")) as c:
            r = c.post(API + "experiments", json={"max_generations": 0}).json()
            key = r["experiment_id"]
            draft = c.post(API + "drafts", json={"experiment_id": key}).json()
            body = {
                "experiment_id": key,
                "draft_id": draft["draft_id"],
                "tier": "tier2_sealed_holdout",
            }
            for _ in range(4):
                result = c.post(API + "evals", json=body)
                assert sentinel not in result.text
                tier = result.json()["tier_outcomes"][-1]
                assert (
                    tier["sealed_summary"]["sample_count"] == 8
                    and tier["trust_level"] == "untrusted"
                )
                assert not tier["counterexamples"] and not tier["bottleneck_profile"]
            denied = c.post(API + "evals", json=body)
            assert (
                denied.status_code == 409
                and denied.json()["code"] == "HOLDOUT_QUERY_LIMIT_EXCEEDED"
            )
            assert sentinel not in c.get(API + f"experiments/{key}/archive").text
            assert sentinel not in c.get(API + f"tasks/{key}/events").text
            arms = c.post(
                API + "experiments/compare", json={"max_generations": 1, "max_evaluations": 1}
            ).json()
            assert len(arms["arms"]) == 4
            assert all(a["sealed_holdout"]["sample_count"] == 8 for a in arms["arms"])
    finally:
        sealed.chmod(0o700)
