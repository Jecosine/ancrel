"""Host and engine boundaries. Providers and evaluators only receive frozen draft artifacts."""

from typing import Protocol

from ancrel_rsi_kernel.ports import OntologyAdapter
from ancrel_task_runtime.models import JsonObject, Sha256

from .models import (
    ArchiveSnapshot,
    BudgetSnapshot,
    BudgetUsage,
    CandidateEvaluation,
    CandidateNode,
    EvolutionCheckpoint,
    HoldoutResult,
    ModelRequest,
    ModelResponse,
    MutationContext,
    MutationProposal,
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
