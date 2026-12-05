"""Host and engine boundaries. Providers and evaluators only receive frozen draft artifacts."""

from pathlib import Path
from typing import Protocol, Self

from ancrel_rsi_kernel.ports import OntologyAdapter
from ancrel_task_runtime.models import (
    IdempotencyRecord,
    JsonObject,
    Sha256,
    TaskReceipt,
    TaskRecord,
)

from .models import (
    ArchiveSnapshot,
    ArmId,
    BudgetSnapshot,
    BudgetUsage,
    CandidateEvaluation,
    CandidateNode,
    CascadeConfig,
    CascadeEvaluationResult,
    CascadeTierOutcome,
    EvolutionCheckpoint,
    EvolutionConfig,
    ExperimentRunSummary,
    FrozenHoldoutRequest,
    HoldoutResult,
    MapElitesConfig,
    MetricVector,
    ModelRequest,
    ModelResponse,
    MutationContext,
    MutationProposal,
    ScopedCodePolicy,
    ScopedDiffResult,
    TrajectoryStep,
)


class ModelProvider(Protocol):
    @property
    def provider_id(self) -> str: ...
    @property
    def model_name(self) -> str: ...
    @property
    def supports_deterministic_seed(self) -> bool: ...
    async def generate(self, request: ModelRequest) -> ModelResponse:
        """Bind request.operation_id to the request content and reuse the receipt on replay."""
        ...


class BudgetControllerPort(Protocol):
    """Reserve before external I/O. A repeated operation must never incur a second charge."""

    def reserve(self, operation_id: str, estimate: BudgetUsage, *, fence_token: int) -> None: ...
    def commit(self, operation_id: str, actual: BudgetUsage, *, fence_token: int) -> None: ...
    def exhausted(self) -> bool: ...
    def usage(self) -> BudgetUsage: ...
    def snapshot(self) -> BudgetSnapshot: ...
    def restore(self, snapshot: BudgetSnapshot) -> None: ...


class MutationOperator(Protocol):
    @property
    def operator_id(self) -> str: ...
    async def propose(self, ctx: MutationContext) -> MutationProposal: ...


class CandidateArchive(Protocol):
    def add(self, node: CandidateNode) -> None: ...
    def select_parents(self, k: int, rng_seed: int) -> tuple[CandidateNode, ...]: ...
    def frontier(self) -> tuple[CandidateNode, ...]: ...
    def snapshot(self) -> ArchiveSnapshot: ...
    def restore(self, snapshot: ArchiveSnapshot, nodes: tuple[CandidateNode, ...]) -> None: ...


class SealedHoldoutEvaluator(Protocol):
    """Experiment-scoped quota shared across frozen winners. Only aggregate results cross out."""

    @property
    def max_queries(self) -> int: ...
    @property
    def remaining_queries(self) -> int: ...

    async def evaluate_holdout(
        self,
        candidate_digest: Sha256,
        artifact_uri: str,
        incumbent_digest: Sha256,
        holdout_window_id: str,
        *,
        reference_digests: tuple[Sha256, ...] = (),
    ) -> HoldoutResult:
        """Use the same sealed observations for every requested paired contrast."""
        ...


class CandidateEvaluator(Protocol):
    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        """Evaluate a frozen draft on development suites and return structured feedback."""
        ...


class ExperimentStore(Protocol):
    def save(self, checkpoint: EvolutionCheckpoint, *, fence_token: int) -> None:
        """Persist the complete checkpoint atomically, rejecting a stale writer."""
        ...

    def load(self, experiment_id: str) -> EvolutionCheckpoint | None: ...


class EvolutionCandidateCodec(Protocol):
    """Resolve parent content and apply proposals through the host's draft adapter."""

    @property
    def ontology(self) -> OntologyAdapter: ...
    def payload(self, node: CandidateNode) -> JsonObject: ...
    def materialize(
        self, parent: CandidateNode, proposal: MutationProposal, *, candidate_id: str
    ) -> CandidateNode:
        """Apply and validate draft material, binding the new node to its digest and lineage."""
        ...


class ScopedCodeOntologyAdapterPort(OntologyAdapter, Protocol):
    """Verify the pinned manifest before accepting edits, including deletes and renames."""

    @staticmethod
    def immutable_manifest(root: Path, immutable_globs: tuple[str, ...]) -> Sha256:
        """Digest the trusted path-sorted manifest of relative names and raw file SHA-256s."""
        ...

    @classmethod
    def from_workspace(cls, root: Path, *, policy: ScopedCodePolicy) -> Self:
        """Inspect filesystem entries before reading bytes. Reject symlinks and path escapes."""
        ...

    def inspect_diff(self, base: JsonObject, candidate: JsonObject) -> ScopedDiffResult:
        """Check scope, manifest and static safety, then emit an LF-normalized path-sorted diff."""
        ...


class StatefulScenario(Protocol):
    """Optional episode-local hook. Each session starts from a frozen candidate and seed."""

    async def reset(self, session_id: str, candidate: CandidateNode, *, seed: int) -> None: ...
    async def step(self, session_id: str, action: JsonObject) -> TrajectoryStep: ...
    async def observe(self, session_id: str) -> JsonObject: ...
    async def score_episode(self, session_id: str) -> MetricVector: ...


class DevelopmentTier(Protocol):
    """Host-supplied Tier-0 verifier or Tier-1 benchmark with its trusted inputs and sandbox."""

    async def __call__(
        self, candidate: CandidateNode, *, operation_id: str, scenario: StatefulScenario | None
    ) -> CascadeTierOutcome: ...


class CascadeEvaluatorPort(CandidateEvaluator, Protocol):
    @classmethod
    def from_config(
        cls,
        config: CascadeConfig,
        *,
        tier0: DevelopmentTier,
        tier1: DevelopmentTier,
        sealed: SealedHoldoutEvaluator,
        scenario: StatefulScenario | None = None,
    ) -> Self: ...

    async def evaluate_cascade(
        self,
        candidate: CandidateNode,
        *,
        operation_id: str,
        holdout: FrozenHoldoutRequest | None = None,
    ) -> CascadeEvaluationResult:
        """Search uses development tiers. Only query sealed for a matching frozen winner."""
        ...


class MapElitesArchivePort(CandidateArchive, Protocol):
    """Frontier IDs index cell elites, including candidates outside the global Pareto front."""

    @classmethod
    def from_config(cls, experiment_id: str, config: MapElitesConfig) -> Self: ...
    def nodes(self) -> tuple[CandidateNode, ...]:
        """Return all retained nodes, including failed lineage, for checkpoint restore."""
        ...


class HostExperimentHelperPort(Protocol):
    def queued_checkpoint(
        self, config: EvolutionConfig, task: TaskRecord
    ) -> EvolutionCheckpoint: ...
    def replay_receipt(self, record: IdempotencyRecord | None) -> TaskReceipt:
        """Recover an already fingerprint-checked command or raise DeliveryUnknownError."""
        ...

    def summarize_arm(self, arm_id: ArmId, checkpoint: EvolutionCheckpoint) -> ExperimentRunSummary:
        """Resolve the frozen winner and its digest from the arm's retained checkpoint."""
        ...
