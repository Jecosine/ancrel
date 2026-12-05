"""Host-owned case selection, execution policy and independent development evidence."""

import json
import sys
from collections.abc import Callable
from pathlib import Path
from statistics import fmean
from time import monotonic
from typing import Any, Literal

from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.models import (
    CandidateNode,
    CascadeTierOutcome,
    CounterexampleTrace,
    MetricVector,
    ObjectiveAxis,
    ProfileHotspot,
)
from ancrel_rsi_evolution.ports import StatefulScenario
from ancrel_rsi_kernel.errors import SandboxCapabilityUnavailableError
from ancrel_rsi_kernel.ports.sandbox import SandboxCapability, SandboxExecutionSpec, SandboxRunner
from ancrel_rsi_kernel.sandbox import SubprocessSandboxRunner
from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, JsonValue

from .policy import check_inputs
from .solver_workspace.solver.verifier.feasibility import verify, weighted_makespan

PACKAGE = Path(__file__).resolve().parent
WORKSPACE = PACKAGE / "solver_workspace"
DEV = WORKSPACE / "benchmarks/dev"
SCHEDULER = "solver/heuristics/scheduler.py"
PARAMETERS = "solver/heuristics/parameters.json"
FAMILIES = ("greedy", "local_search", "tabu_like")
BUCKETS = ("under_50ms", "50_to_250ms", "over_250ms")
Mode = Literal["production", "dev_trusted_local"]
PRODUCTION = SandboxCapability(
    os_isolation=True,
    network_policy="deny",
    read_only_root=True,
    max_memory_mb=256,
    max_cpu_seconds=12,
    max_wall_seconds=15,
    max_output_bytes=65536,
    max_concurrency=4,
    runtime_healthy=True,
)
LOCAL = SandboxCapability(
    os_isolation=False,
    network_policy="unrestricted",
    max_memory_mb=None,
    max_cpu_seconds=None,
    max_output_bytes=65536,
    max_concurrency=1,
)


class Output(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    answers: list[Any]
    search_family: Literal["greedy", "local_search", "tabu_like"]
    solve_ms: FiniteFloat = Field(ge=0)
    cpu: FiniteFloat = Field(ge=0)
    memory_mb: FiniteFloat = Field(ge=0)
    hotspots: list[ProfileHotspot]


class Execution:
    def __init__(self, mode: Mode, runner: SandboxRunner | None) -> None:
        if mode not in ("production", "dev_trusted_local"):
            raise ValueError("Unknown execution mode")
        self.mode = mode
        self.local = mode == "dev_trusted_local"
        self.runner = (runner or SubprocessSandboxRunner()) if self.local else runner
        self.requirements = LOCAL if self.local else PRODUCTION

    def ready(self) -> SandboxRunner:
        if self.runner is None:
            raise SandboxCapabilityUnavailableError("No isolated runner configured")
        try:
            ok, missing = self.runner.declared_capabilities().satisfies(self.requirements)
        except OSError as exc:
            raise SandboxCapabilityUnavailableError("Sandbox health probe failed") from exc
        if not ok:
            raise SandboxCapabilityUnavailableError(
                "Runner lacks required capabilities", details={"missing": list(missing)}
            )
        return self.runner


class BenchmarkTier:
    """Two fresh processes run the same artifact and seed. Only the host computes feasibility."""

    def __init__(
        self,
        tier: Literal["tier0_invariants", "tier1_dev_benchmark"],
        execution: Execution,
        resolve: Callable[[CandidateNode], Path],
        *,
        seed: int = 17,
        entrypoint: str = "runner_entry.py",
    ) -> None:
        self.tier = tier
        self.execution = execution
        self.resolve = resolve
        self.seed = seed
        self.entrypoint = entrypoint

    async def __call__(
        self, candidate: CandidateNode, *, operation_id: str, scenario: StatefulScenario | None
    ) -> CascadeTierOutcome:
        check_inputs(WORKSPACE)
        runner = self.execution.ready()
        folder = self.resolve(candidate)
        local = self.execution.local
        cases = [json.loads(line) for line in (DEV / "cases.jsonl").read_text().splitlines()]
        if self.tier == "tier0_invariants":
            cases = cases[:3]
        spec = SandboxExecutionSpec(
            argv=[
                sys.executable if local else "python",
                "-IB",
                str((folder if local else Path("/workspace")) / self.entrypoint),
                str((DEV if local else Path("/cases")) / "cases.jsonl"),
                str(self.seed),
                str(len(cases)),
            ],
            requirements=self.execution.requirements,
            timeout_seconds=15,
            candidate_directory=str(folder),
            case_directory=str(DEV),
        )
        started = monotonic()
        wall = cpu = 0.0
        memory = []
        outputs = []
        errors = []
        for _ in range(2):
            start = monotonic()
            result = await runner.run(spec)
            wall += result.wall_seconds if result.wall_seconds is not None else monotonic() - start
            reserved_cpu = not local and result.exit_code != 0 and result.cpu_seconds is None
            if result.cpu_seconds is not None:
                cpu += result.cpu_seconds
            elif reserved_cpu:
                # Killed containers can lose their counters. Charge the enforced ceiling.
                cpu += self.execution.requirements.max_cpu_seconds or 0
            try:
                if result.exit_code:
                    raise ValueError(f"Runner exited with code {result.exit_code}")
                output = Output.model_validate_json(result.stdout)
                if len(output.answers) != len(cases):
                    raise ValueError("Incorrect number of schedules")
                if not local and (
                    result.cpu_seconds is None
                    or result.peak_memory_mb is None
                    or result.wall_seconds is None
                ):
                    raise SandboxCapabilityUnavailableError("Runner measurements unavailable")
                if result.cpu_seconds is None:
                    cpu += output.cpu
                memory.append(
                    result.peak_memory_mb if result.peak_memory_mb is not None else output.memory_mb
                )
                outputs.append(output)
            except ValueError:
                errors.append(
                    CounterexampleTrace(
                        case_id=cases[0]["id"],
                        invariant_name="execution",
                        summary="Could not verify runner output",
                        details={
                            "exit_code": result.exit_code,
                            "seed": self.seed,
                            "cpu_charged_at_limit": reserved_cpu,
                        },
                    )
                )
                break
        gaps = []
        if not errors:
            for case, one, two in zip(cases, outputs[0].answers, outputs[1].answers, strict=True):
                error = verify(case, one, two)
                if error:
                    errors.append(
                        error.model_copy(update={"details": {**error.details, "seed": self.seed}})
                    )
                    break
                gaps.append(weighted_makespan(case, one) / case["lower_bound"] - 1)
        objectives: tuple[ObjectiveAxis, ...] = ()
        behavior: dict[str, float | str] = {}
        hotspots: list[JsonValue] = []
        if not errors:
            # End-to-end external timing is authoritative for isolated runs.
            ms = (fmean(out.solve_ms for out in outputs) if local else wall * 500) / len(cases)
            objectives = tuple(
                ObjectiveAxis(name=name, value=value, direction="minimize", unit=unit)
                for name, value, unit in (
                    ("optimality_gap", fmean(gaps), "ratio"),
                    ("solve_time_ms", ms, "ms"),
                    ("peak_memory_mb", max(memory), "MiB"),
                )
            )
            behavior = {
                "runtime_bucket": BUCKETS[0 if ms < 50 else 1 if ms < 250 else 2],
                "search_family": outputs[0].search_family,
            }
            hotspots = [h.model_dump(mode="json") for h in outputs[0].hotspots]
        return CascadeTierOutcome(
            tier=self.tier,
            verdict="failed" if errors else "passed",
            trust_level="untrusted" if local else "verified",
            counterexamples=tuple(errors),
            reason_code="INVARIANT_VETOED" if errors else None,
            duration_ms=int((monotonic() - started) * 1000),
            metrics=MetricVector(
                hard_invariants_passed=not errors or self.tier == "tier1_dev_benchmark",
                objectives=objectives,
                behavior_descriptors=behavior,
                cost_metrics=usage(cpu=cpu, wall=wall),
            ),
            bottleneck_profile={
                "hotspots": hotspots,
                "largest_gaps": [
                    {"case_id": case["id"], "gap": gap}
                    for case, gap in sorted(
                        zip(cases, gaps, strict=False), key=lambda pair: (-pair[1], pair[0]["id"])
                    )[:5]
                ],
                "case_ids": [c["id"] for c in cases],
                "completed": len(gaps),
            },
        )
