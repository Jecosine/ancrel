"""Public ontology, evidence, policy and release records for RSI hosts."""

from typing import Annotated, Literal

from ancrel_task_runtime.models import Identifier, JsonObject, Sha256, WireModel
from pydantic import AwareDatetime, Field, NonNegativeInt, PositiveInt

Verdict = Literal["passed", "failed", "not_evaluated", "untrusted"]
TrustLevel = Literal["verified", "partial", "untrusted", "none"]
Ratio = Annotated[float, Field(ge=0, le=1)]
RelativeURI = Annotated[
    str, Field(pattern=r"^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$")
]


class Scope(WireModel):
    scope_id: Identifier
    accepted_revision: Identifier | None


class ArtifactRef(WireModel):
    artifact_id: Identifier
    parent_artifact_id: Identifier | None
    relative_uri: RelativeURI
    sha256: Sha256
    bytes: NonNegativeInt
    complete: bool


class OntologyRevision(WireModel):
    scope_id: Identifier
    revision_id: Identifier
    parent_revision: Identifier | None
    artifact: ArtifactRef
    created_at: AwareDatetime


class Draft(WireModel):
    scope_id: Identifier
    draft_id: Identifier
    base_revision: Identifier
    draft_revision: PositiveInt
    content_sha256: Sha256
    external_modified: bool


class UnifiedDiffPayload(WireModel):
    diff: str
    label: str = "Changes"


class DraftChange(WireModel):
    draft_id: Identifier
    base_revision: Identifier
    expected_draft_revision: PositiveInt
    patch: UnifiedDiffPayload


class EvaluationSuite(WireModel):
    suite_id: Identifier
    tier: Identifier
    case_ids: list[Identifier]


class FrozenEvalContext(WireModel):
    suites: list[EvaluationSuite]
    candidate_digest: Sha256
    input_fingerprint: Sha256


class PerCaseOutcome(WireModel):
    case_id: Identifier
    verdict: Verdict
    trust_level: TrustLevel
    violations: list[str]


class EvaluationTierSummary(WireModel):
    tier: Identifier
    case_ids: list[Identifier]
    coverage: Ratio


class EvaluationRun(WireModel):
    eval_run_id: Identifier
    candidate_digest: Sha256
    input_fingerprint: Sha256
    verdict: Verdict
    trust_level: TrustLevel
    tiers: list[EvaluationTierSummary]
    outcomes: list[PerCaseOutcome]
    unique_case_count: NonNegativeInt
    violations: list[str]


class ApprovalPolicyConfig(WireModel):
    policy_version: Identifier
    min_coverage: Ratio
    max_failed_cases: NonNegativeInt
    allow_unverified_with_ack: bool


class ReleasePreview(WireModel):
    preview_id: Identifier
    scope_id: Identifier
    expires_at: AwareDatetime
    material_sha256: Sha256
    base_revision: Identifier
    eval_run_id: Identifier
    eval_verdict: Verdict
    eval_verdict_digest: Sha256
    diff_digest: Sha256
    target_uri: Identifier
    target_pre_sha256: Sha256
    requires_unverified_ack: bool


class ApprovalRecord(WireModel):
    approval_id: Identifier
    preview_id: Identifier
    actor: Identifier
    policy_version: Identifier
    approved_at: AwareDatetime
    unverified_acknowledged_by: Identifier | None
    reason: Identifier


class WritebackJournalEntry(WireModel):
    journal_id: Identifier
    preview_id: Identifier
    approval_id: Identifier
    target_uri: Identifier
    state: Literal["INTENT", "APPLIED", "COMMITTED", "RECONCILED", "CONFLICT_HELD"]
    pre_target_digest: Sha256
    post_target_digest: Sha256
    observed_target_digest: Sha256 | None
    updated_at: AwareDatetime


class ReleaseRecord(WireModel):
    release_id: Identifier
    revision_id: Identifier
    approval_id: Identifier
    journal_id: Identifier


class InternalRollback(WireModel):
    kind: Literal["internal_rollback"]
    release_id: Identifier
    actor: Identifier
    base_revision: Identifier


class ExternalRevert(WireModel):
    kind: Literal["external_revert"]
    release_id: Identifier
    actor: Identifier
    target_uri: Identifier
    expected_target_digest: Sha256


RollbackRequest = InternalRollback | ExternalRevert


class VerbSpec(WireModel):
    name: Identifier
    input_schema: JsonObject
    capability: Identifier
    human_only: bool
    idempotency_scope: Identifier


class CommandContext(WireModel):
    command_id: Identifier
    trace_id: Identifier
    scope_id: Identifier
    actor: Identifier
    capabilities: list[str]
    idempotency_key: Identifier | None
    base_revision: Identifier | None
    task_id: Identifier | None = None
    draft_id: Identifier | None = None
