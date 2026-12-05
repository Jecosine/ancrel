"""Strict RFC-0003 records shared by the search engine, host adapters and offline validators."""

from typing import Annotated, Literal, Self, get_args

from ancrel_rsi_kernel.models import EvaluationRun, TrustLevel, UnifiedDiffPayload, Verdict
from ancrel_task_runtime.models import Identifier, JsonObject, Sha256, WireModel
from pydantic import (
    AwareDatetime,
    Field,
    FiniteFloat,
    NonNegativeInt,
    PositiveInt,
    model_validator,
)

Quantity = Annotated[FiniteFloat, Field(ge=0)]
ArmId = Literal["incumbent", "single_shot", "best_of_n", "reflective_evolution"]
ArchiveKind = Literal["pareto", "map_elites"]
Tier = Literal["tier0_invariants", "tier1_dev_benchmark", "tier2_sealed_holdout"]
CASCADE_TIER_ORDER: tuple[Tier, ...] = (
    "tier0_invariants",
    "tier1_dev_benchmark",
    "tier2_sealed_holdout",
)


class BudgetLimits(WireModel):
    """Inclusive hard ceilings per experiment or comparison arm. Zero disables that resource."""

    max_llm_tokens: NonNegativeInt
    max_cost_usd: Quantity
    max_sandbox_cpu_seconds: Quantity
    max_wall_clock_seconds: Quantity
    max_generations: NonNegativeInt
    max_evaluations: NonNegativeInt


class BudgetUsage(WireModel):
    """The same six dimensions, measured as actual consumption or a reservation's upper bound."""

    consumed_llm_tokens: NonNegativeInt
    consumed_cost_usd: Quantity
    consumed_sandbox_cpu_seconds: Quantity
    consumed_wall_clock_seconds: Quantity
    consumed_generations: NonNegativeInt
    consumed_evaluations: NonNegativeInt

    def fits(self, limits: BudgetLimits) -> bool:
        return (
            self.consumed_llm_tokens <= limits.max_llm_tokens
            and self.consumed_cost_usd <= limits.max_cost_usd
            and self.consumed_sandbox_cpu_seconds <= limits.max_sandbox_cpu_seconds
            and self.consumed_wall_clock_seconds <= limits.max_wall_clock_seconds
            and self.consumed_generations <= limits.max_generations
            and self.consumed_evaluations <= limits.max_evaluations
        )


class BudgetOperation(WireModel):
    """An operation with no actuals is outstanding and still counts against every ceiling."""

    operation_id: Identifier
    fence_token: PositiveInt
    reserved: BudgetUsage
    actual: BudgetUsage | None


class BudgetSnapshot(WireModel):
    """Replayable ledger including pending reservations and receipts for completed operations."""

    experiment_id: Identifier
    limits: BudgetLimits
    operations: tuple[BudgetOperation, ...]


class ObjectiveAxis(WireModel):
    """Pareto dominance compares values in the direction declared on each named axis."""

    name: Identifier
    direction: Literal["minimize", "maximize"]
    value: FiniteFloat
    unit: str = ""
    ci_low: FiniteFloat | None = None
    ci_high: FiniteFloat | None = None


class MetricVector(WireModel):
    """Development evidence, named behavior coordinates and the cost of this evaluation."""

    hard_invariants_passed: bool
    objectives: tuple[ObjectiveAxis, ...]
    behavior_descriptors: dict[str, FiniteFloat | str] = Field(default_factory=dict)
    cost_metrics: BudgetUsage | None = None
    diagnostics_ref: Identifier | None = None


class CounterexampleTrace(WireModel):
    """A development case and reproducible evidence for the violated invariant."""

    case_id: Identifier
    invariant_name: Identifier
    summary: Identifier
    details: JsonObject = Field(default_factory=dict)


class PairedConfidenceInterval(WireModel):
    """95% interval for candidate minus reference on one objective, using paired observations."""

    reference_digest: Sha256
    objective: Identifier
    direction: Literal["minimize", "maximize"]
    paired_delta: FiniteFloat
    ci_low: FiniteFloat
    ci_high: FiniteFloat
    confidence_level: Annotated[float, Field(ge=0.95, le=0.95)] = 0.95
    method: Literal["paired_bootstrap", "paired_wilson"]

    @model_validator(mode="after")
    def check_interval(self) -> Self:
        if self.ci_low > self.ci_high:
            raise ValueError("Confidence bounds must be ordered")
        return self


class HoldoutResult(WireModel):
    """Aggregate-only output. Failed or unavailable evaluations may carry no estimates."""

    candidate_digest: Sha256
    holdout_window_id: Identifier
    verdict: Verdict
    sample_count: NonNegativeInt
    objectives: tuple[ObjectiveAxis, ...]
    comparisons: tuple[PairedConfidenceInterval, ...]
    worst_stratum: Identifier | None = None
    worst_stratum_score: FiniteFloat | None = None


class CascadeTierOutcome(WireModel):
    """Four-state tier result. Per-case diagnostics are restricted to development tiers."""

    tier: Tier
    verdict: Verdict
    trust_level: TrustLevel
    short_circuited: bool = False
    reason_code: Identifier | None = None
    duration_ms: NonNegativeInt
    metrics: MetricVector | None = None
    counterexamples: tuple[CounterexampleTrace, ...] = ()
    bottleneck_profile: JsonObject = Field(default_factory=dict)
    sealed_summary: HoldoutResult | None = None

    @model_validator(mode="after")
    def check_evidence_boundary(self) -> Self:
        if self.tier == "tier2_sealed_holdout":
            if self.counterexamples or self.bottleneck_profile or self.metrics is not None:
                raise ValueError("Sealed outcomes can contain only aggregate evidence")
            if self.sealed_summary is not None and self.sealed_summary.verdict != self.verdict:
                raise ValueError("Sealed verdicts must agree")
        elif self.sealed_summary is not None:
            raise ValueError("Only the sealed tier can supply sealed evidence")
        return self


class CascadeEvaluationReport(WireModel):
    """Kernel gate evidence with development diagnostics and aggregate sealed outcomes."""

    eval_run: EvaluationRun
    tier_outcomes: tuple[CascadeTierOutcome, ...]
    aggregate_metrics: MetricVector
    veto_reason: Identifier | None = None


class CandidateNode(WireModel):
    """Immutable candidate identity, ancestry and evaluation evidence for archive selection."""

    candidate_id: Identifier
    parent_ids: tuple[Identifier, ...]
    generation: NonNegativeInt
    mutation_operator: Identifier
    draft_ref: Identifier
    artifact_sha256: Sha256
    eval_run_id: Identifier | None = None
    tier_outcomes: tuple[CascadeTierOutcome, ...] = ()
    metrics: MetricVector | None = None
    status: Literal["proposed", "evaluated"]
    verdict: Verdict
    is_pareto_frontier: bool = False
    pareto_rank: NonNegativeInt | None = None
    map_elites_cell: Identifier | None = None
    failure_summary: str | None = None
    created_at: AwareDatetime

    @model_validator(mode="after")
    def check_elite_evidence(self) -> Self:
        if self.is_pareto_frontier or self.map_elites_cell is not None:
            if self.verdict != "passed" or not (
                self.metrics and self.metrics.hard_invariants_passed
            ):
                raise ValueError("Archive elites require passing evidence and hard invariants")
        return self


class ArchiveSnapshot(WireModel):
    """Compact archive index. Restore it alongside the retained nodes in the same checkpoint."""

    experiment_id: Identifier
    archive_kind: ArchiveKind
    frontier_ids: tuple[Identifier, ...]
    cells: dict[str, Identifier]
    total_evaluated: NonNegativeInt
    total_failed_retained: NonNegativeInt
    created_at: AwareDatetime


class Experiment(WireModel):
    """Durable task-scoped search status. A budget stop preserves the last archive and winner."""

    experiment_id: Identifier
    scope_id: Identifier
    task_id: Identifier
    base_revision: Identifier
    status: Literal["queued", "running", "budget_exhausted", "succeeded", "failed", "cancelled"]
    budget_limits: BudgetLimits
    budget_usage: BudgetUsage
    seed: int
    checkpoint_ref: Identifier | None
    incumbent_id: Identifier
    best_candidate_id: Identifier | None
    archive_snapshot: ArchiveSnapshot | None
    created_at: AwareDatetime
    updated_at: AwareDatetime

    @model_validator(mode="after")
    def check_budget_and_archive(self) -> Self:
        if not self.budget_usage.fits(self.budget_limits):
            raise ValueError("Experiment usage exceeds its budget")
        if self.archive_snapshot and self.archive_snapshot.experiment_id != self.experiment_id:
            raise ValueError("Archive belongs to another experiment")
        return self


class BlindTestArmResult(WireModel):
    """One frozen development winner, its actual search spend and its sealed comparison."""

    arm_id: ArmId
    winner_candidate_id: Identifier
    summary: Identifier
    consumed_budget: BudgetUsage
    sealed_holdout: HoldoutResult
    cost_usd_per_unit_gain: Quantity | None = None


class BlindTestComparison(WireModel):
    """Four distinct arms share provider revision, split, seed and per-arm hard ceilings."""

    comparison_id: Identifier
    model: Identifier
    dev_suite_id: Identifier
    holdout_window_id: Identifier
    reproducibility_seed: int
    budget_limits: BudgetLimits
    arms: Annotated[tuple[BlindTestArmResult, ...], Field(min_length=4, max_length=4)]
    recommendation: Literal[
        "promote_reflective", "keep_cheaper_baseline", "inconclusive_need_more_samples"
    ]

    @model_validator(mode="after")
    def check_arms(self) -> Self:
        if {arm.arm_id for arm in self.arms} != set(get_args(ArmId)):
            raise ValueError("Each of the four comparison arms must occur once")
        if any(arm.sealed_holdout.holdout_window_id != self.holdout_window_id for arm in self.arms):
            raise ValueError("All arms must use the comparison's sealed window")
        if any(not arm.consumed_budget.fits(self.budget_limits) for arm in self.arms):
            raise ValueError("An arm exceeds the shared budget")
        return self


class ModelMessage(WireModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ModelRequest(WireModel):
    """Operation identity is part of the request so retries can reuse a provider receipt."""

    operation_id: Identifier
    model: Identifier
    messages: Annotated[tuple[ModelMessage, ...], Field(min_length=1)]
    temperature: Quantity = 0.2
    max_tokens: PositiveInt = 4096
    seed: int | None = None
    response_schema: JsonObject | None = None
    provider_options: JsonObject = Field(default_factory=dict)


class TokenUsage(WireModel):
    prompt_tokens: NonNegativeInt
    completion_tokens: NonNegativeInt
    estimated_cost_usd: Quantity


class ModelResponse(WireModel):
    content: str
    parsed_json: JsonObject | None = None
    usage: TokenUsage
    provider_model_id: Identifier
    latency_ms: NonNegativeInt


class CandidateEvaluation(WireModel):
    """Development evaluation and feedback used to update a proposed node before archiving."""

    eval_run_id: Identifier
    verdict: Verdict
    tier_outcomes: tuple[CascadeTierOutcome, ...]
    metrics: MetricVector
    feedback: str


class MutationContext(WireModel):
    """Inputs for a replayable mutation, including normalized draft content for crossover."""

    operation_id: Identifier
    parent: CandidateNode
    parent_payload: JsonObject
    feedback: str
    siblings: tuple[CandidateNode, ...] = ()
    sibling_payloads: dict[str, JsonObject] = Field(default_factory=dict)
    rng_seed: int


class MutationProposal(WireModel):
    """The operator returns exactly one unified diff or full normalized domain payload."""

    parent_candidate_id: Identifier
    additional_parent_ids: tuple[Identifier, ...] = ()
    operator_id: Identifier
    rationale: Identifier
    patch: UnifiedDiffPayload | None = None
    full_payload: JsonObject | None = None
    model_usage: TokenUsage | None = None

    @model_validator(mode="after")
    def check_material(self) -> Self:
        if (self.patch is None) == (self.full_payload is None):
            raise ValueError("Supply exactly one of patch and full_payload")
        return self


class EvolutionConfig(WireModel):
    """Frozen experiment inputs bound before candidate generation starts."""

    experiment_id: Identifier
    scope_id: Identifier
    task_id: Identifier
    base_revision: Identifier
    incumbent_id: Identifier
    seed: int
    budget_limits: BudgetLimits
    archive_kind: ArchiveKind = "pareto"
    max_holdout_queries_per_experiment: NonNegativeInt


class EvolutionCheckpoint(WireModel):
    """Atomically persist the experiment, retained nodes and budget receipts at a fenced step."""

    experiment: Experiment
    nodes: tuple[CandidateNode, ...]
    budget: BudgetSnapshot
    next_operation_id: Identifier | None


class ScopedCodePolicy(WireModel):
    """Trusted scope configuration pinned when the workspace is opened."""

    mutable_globs: Annotated[tuple[Identifier, ...], Field(min_length=1)]
    immutable_globs: Annotated[tuple[Identifier, ...], Field(min_length=1)]
    immutable_manifest_sha256: Sha256
    forbidden_imports: tuple[Identifier, ...] = (
        "subprocess",
        "socket",
        "ctypes",
        "shutil",
        "urllib",
        "http",
        "ftplib",
        "multiprocessing",
        "importlib",
        "os",
        "sys",
    )
    forbidden_calls: tuple[Identifier, ...] = ("eval", "exec", "__import__", "compile", "open")
    max_changed_files: PositiveInt = 16
    max_diff_bytes: PositiveInt = 256 * 1024


class CodeMutationDiagnostic(WireModel):
    code: Identifier
    path: str
    message: Identifier
    line: PositiveInt | None = None


class ScopedDiffResult(WireModel):
    """Accepted changes have a deterministic patch. A rejection carries diagnostics."""

    changed_paths: tuple[Identifier, ...]
    patch: UnifiedDiffPayload | None
    diagnostics: tuple[CodeMutationDiagnostic, ...] = ()

    @model_validator(mode="after")
    def check_result(self) -> Self:
        if (self.patch is None) != bool(self.diagnostics):
            raise ValueError("A rejected diff requires diagnostics and an accepted diff a patch")
        return self


class TrajectoryStep(WireModel):
    session_id: Identifier
    turn_index: NonNegativeInt
    timestamp: AwareDatetime
    memory_state_digest: Sha256
    observation: JsonObject
    expected_behavior: JsonObject | None = None


class TierSpec(WireModel):
    tier: Tier
    suite_id: Identifier


class CascadeConfig(WireModel):
    tiers: tuple[TierSpec, TierSpec, TierSpec]

    @model_validator(mode="after")
    def check_order(self) -> Self:
        if tuple(spec.tier for spec in self.tiers) != CASCADE_TIER_ORDER:
            raise ValueError("Expected invariant, development and sealed tiers in order")
        return self


class FrozenHoldoutRequest(WireModel):
    """Host-resolved artifact readable by the independent judge under its own identity."""

    candidate_digest: Sha256
    artifact_uri: Identifier
    incumbent_digest: Sha256
    holdout_window_id: Identifier
    reference_digests: tuple[Sha256, ...] = ()


class CascadeEvaluationResult(CascadeEvaluationReport):
    """Solver specialization of the existing CascadeEvaluationReport wire format."""

    @model_validator(mode="after")
    def check_cascade(self) -> Self:
        if tuple(outcome.tier for outcome in self.tier_outcomes) != CASCADE_TIER_ORDER:
            raise ValueError("All three tier outcomes are required in evaluation order")
        first, *later = self.tier_outcomes
        if first.verdict == "passed" and not self.aggregate_metrics.hard_invariants_passed:
            raise ValueError("Passing Tier-0 requires passing hard-invariant evidence")
        if first.verdict == "failed":
            if (
                self.eval_run.verdict != "failed"
                or self.aggregate_metrics.hard_invariants_passed
                or not first.counterexamples
                or first.short_circuited
                or (first.metrics is not None and first.metrics.hard_invariants_passed)
            ):
                raise ValueError("A Tier-0 veto requires failed invariants and a counterexample")
            for tier in later:
                if (
                    not tier.short_circuited
                    or tier.verdict != "not_evaluated"
                    or tier.reason_code != "short_circuited_by_tier0_veto"
                    or tier.duration_ms
                    or tier.metrics
                    or tier.counterexamples
                    or tier.bottleneck_profile
                    or tier.sealed_summary
                ):
                    raise ValueError("Tier-0 veto must short-circuit both remaining tiers")
        return self


class BehaviorAxisSpec(WireModel):
    """Declare categories or ascending numeric cut points (equality enters the upper bin)."""

    name: Identifier
    categories: tuple[Identifier, ...] = ()
    cut_points: tuple[FiniteFloat, ...] = ()

    @model_validator(mode="after")
    def check_bins(self) -> Self:
        if bool(self.categories) == bool(self.cut_points):
            raise ValueError("Specify either categories or numeric cut points")
        if len(set(self.categories)) != len(self.categories):
            raise ValueError("Duplicate category")
        if tuple(sorted(set(self.cut_points))) != self.cut_points:
            raise ValueError("Cut points must be strictly increasing")
        return self


class MapElitesConfig(WireModel):
    """Cell keys are compact JSON arrays of ordered coordinates (labels or bin indices).

    Fitness axes are compared lexicographically within a cell.
    """

    axes: Annotated[tuple[BehaviorAxisSpec, ...], Field(min_length=1)]
    fitness_axes: Annotated[
        tuple[tuple[Identifier, Literal["minimize", "maximize"]], ...], Field(min_length=1)
    ]

    @model_validator(mode="after")
    def check_axis_names(self) -> Self:
        if len({axis.name for axis in self.axes}) != len(self.axes):
            raise ValueError("Duplicate behavior axis")
        if len({name for name, _ in self.fitness_axes}) != len(self.fitness_axes):
            raise ValueError("Duplicate fitness axis")
        return self


class ProfileHotspot(WireModel):
    """One entry in the development tier's bottleneck_profile['hotspots'] array."""

    path: Identifier
    function: Identifier
    cpu_seconds: Quantity
    calls: NonNegativeInt
    case_id: Identifier | None = None


class CodeMutatorContext(MutationContext):
    """Development-only feedback and ordered numeric parameter choices."""

    counterexamples: tuple[CounterexampleTrace, ...] = ()
    hotspots: tuple[ProfileHotspot, ...] = ()
    parameter_specs: dict[
        Identifier, Annotated[tuple[int | FiniteFloat, ...], Field(min_length=1)]
    ] = Field(default_factory=dict)


class ExperimentRunSummary(WireModel):
    arm_id: ArmId
    experiment_id: Identifier
    winner_candidate_id: Identifier
    winner_digest: Sha256
    consumed_budget: BudgetUsage
