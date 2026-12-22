"""Strict WireModel mirrors for all 21 record types across the 4 research schemas."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import UTC, datetime
from typing import Annotated, Any, Literal, cast

from ancrel_task_runtime.models import Sha256, WireModel
from pydantic import (
    AfterValidator,
    Field,
    model_validator,
)

MAX_SAFE_INT = 9007199254740991  # 2**53 - 1
_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:/@-]*$")
_DIGEST_RE = re.compile(r"^[0-9a-f]{64}$")
_SHORT_HASH_RE = re.compile(r"^[0-9a-f]{12}$")
_VERSION_RE = re.compile(r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
_DECIMAL_RE = re.compile(r"^-?(0|[1-9][0-9]*)(\.[0-9]+)?$")
_NON_WS_RE = re.compile(r"\S")
_RFC3339_Z_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$")


def _validate_non_ws(value: str) -> str:
    if not _NON_WS_RE.search(value):
        raise ValueError("String must contain at least one non-whitespace character")
    return value


def _validate_utc_time(value: str) -> str:
    if not _RFC3339_Z_RE.match(value):
        raise ValueError("Timestamp must be RFC3339 UTC ending with 'Z'")
    # Validate calendar date/time via datetime.fromisoformat
    parsed = datetime.fromisoformat(value[:-1] + "+00:00")
    if parsed.utcoffset() != UTC.utcoffset(parsed):
        raise ValueError("Timestamp must be UTC")
    return value


def _validate_unique_tuple(value: tuple[Any, ...]) -> tuple[Any, ...]:
    seen: list[str] = []
    seen_set: set[str] = set()
    for item in value:
        key = canonical_json(
            item.model_dump(mode="json", exclude_unset=True)
            if isinstance(item, WireModel)
            else item
        )
        if key in seen_set:
            raise ValueError("Array elements must be unique")
        seen_set.add(key)
        seen.append(key)
    return value


def _no_unpaired_surrogates(value: str) -> str:
    for ch in value:
        code = ord(ch)
        if 0xD800 <= code <= 0xDFFF:
            raise ValueError("Unpaired UTF-16 surrogate code point is forbidden")
    return value


Id = Annotated[str, Field(min_length=1, max_length=160, pattern=_ID_RE.pattern)]
Digest = Annotated[str, Field(min_length=64, max_length=64, pattern=_DIGEST_RE.pattern)]
ShortHash = Annotated[str, Field(min_length=12, max_length=12, pattern=_SHORT_HASH_RE.pattern)]
UtcTime = Annotated[str, AfterValidator(_validate_utc_time)]
Version = Annotated[str, Field(pattern=_VERSION_RE.pattern)]
DecimalStr = Annotated[str, Field(pattern=_DECIMAL_RE.pattern)]
SafeNonNegInt = Annotated[int, Field(ge=0, le=MAX_SAFE_INT)]
SafePosInt = Annotated[int, Field(ge=1, le=MAX_SAFE_INT)]
Text4096 = Annotated[str, Field(min_length=1, max_length=4096), AfterValidator(_validate_non_ws)]
Text8192 = Annotated[
    str,
    Field(min_length=1, max_length=8192),
    AfterValidator(_validate_non_ws),
    AfterValidator(_no_unpaired_surrogates),
]
Text2048 = Annotated[str, Field(min_length=1, max_length=2048), AfterValidator(_validate_non_ws)]
Text1024 = Annotated[str, Field(min_length=1, max_length=1024), AfterValidator(_validate_non_ws)]
Text256 = Annotated[str, Field(min_length=1, max_length=256), AfterValidator(_validate_non_ws)]
Text128 = Annotated[str, Field(min_length=1, max_length=128), AfterValidator(_validate_non_ws)]
DisplayLabel = Annotated[str, Field(min_length=1, max_length=72), AfterValidator(_validate_non_ws)]

Capability = Literal[
    "read.approved",
    "draft.local",
    "brief.emit",
    "ref.quote",
    "ref.bundle",
    "memory.read",
    "memory.propose",
    "probe.run",
    "proposal.submit",
]
BUDGET_UNITS: tuple[str, ...] = (
    "calls",
    "llm_tokens",
    "usd_micros",
    "sandbox_cpu_ms",
    "wall_ms",
    "generations",
    "evaluations",
    "gpu_ms",
    "human_minutes",
    "holdout_queries",
)
Horizon = Literal["current_submission", "next_paper", "long_term_program", "archived"]
VisibilityBucket = Literal["main_trunk", "side_branch", "findings_vault"]
DiscoveryRelation = Literal[
    "supports_trunk",
    "derived_spinoff",
    "tangential",
    "prerequisite",
    "long_term_seed",
    "negative_result",
]
ResearchQuestionRole = Literal["primary", "supporting", "derived"]
ResearchQuestionStatus = Literal["active", "paused", "answered", "parked", "promoted_to_study"]
TrunkBinding = Literal["main_trunk", "side_branch"]
TargetKind = Literal["prose", "figure", "table", "cell", "experiment", "claim", "branch"]
RefBundleStatus = Literal["open", "sent", "resolved", "stale"]
SignalType = Literal["observation", "failure", "missing_data", "measurement_fault", "review"]
HypothesisStatus = Literal[
    "proposed", "probing", "supported", "conditional", "falsified", "paused", "promoted"
]
ProbeOutcome = Literal[
    "observed", "invalid", "inconclusive", "supported", "conditional", "falsified"
]
Verdict = Literal["passed", "failed", "not_evaluated", "untrusted"]
NextStep = Literal["stop", "collect", "probe", "review", "propose"]
DecisionAction = Literal[
    "mission.scope",
    "probe.run",
    "review",
    "proposal.submit",
    "pause",
    "resume",
    "revise",
    "promote_to_new_study",
]
DecisionOutcome = Literal["approved", "rejected", "deferred", "accepted", "applied"]
InterventionSignalType = Literal["correction", "rejection", "approval", "edit", "quote_comment"]
PreferencePolarity = Literal["dont", "do", "constraint"]
PreferenceStatus = Literal["draft", "active", "paused", "retired"]
ScopeDimension = Literal[
    "user",
    "project",
    "kit",
    "work",
    "branch",
    "section",
    "language",
    "task_type",
    "venue",
    "study",
    "rq",
    "horizon",
    "visibility_bucket",
]

# ---------- Canonical JSON & Digest Helpers (SPI §1) ----------


def canonical_json(value: object) -> str:
    """Serialize normalized JSON value for H(x) without ASCII escaping."""
    return json.dumps(
        value, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )


def digest_value(value: object) -> Sha256:
    """H(x) = lowercase SHA-256 of UTF-8 canonical JSON (ensure_ascii=False)."""
    if isinstance(value, WireModel):
        value = value.model_dump(mode="json", exclude_unset=True)
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def digest_bytes(data: bytes) -> Sha256:
    return hashlib.sha256(data).hexdigest()


def format_utc(value: datetime) -> str:
    """Canonical UTC write-time string: YYYY-MM-DDTHH:MM:SS.ffffffZ."""
    if value.utcoffset() is None:
        raise ValueError("A timezone-aware datetime is required")
    return value.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    obj: dict[str, Any] = {}
    for key, val in pairs:
        if key in obj:
            raise ValueError(f"Duplicate JSON key: {key!r}")
        obj[key] = val
    return obj


def _reject_floats(value: str) -> object:
    raise ValueError(f"Floating-point numbers are forbidden in research records: {value}")


def parse_strict_json(raw: bytes | str) -> object:
    """Parse UTF-8 JSON once, rejecting duplicate keys, NaN/Infinity, and floats."""
    text = raw.decode("utf-8", errors="strict") if isinstance(raw, bytes) else raw
    _no_unpaired_surrogates(text)
    return json.loads(
        text,
        object_pairs_hook=_reject_duplicate_keys,
        parse_float=_reject_floats,
        parse_constant=lambda c: (_ for _ in ()).throw(ValueError(f"Invalid JSON constant: {c}")),
    )


# ---------- Shared Sub-models ----------


class Budget(WireModel):
    """Sparse fixed-unit integer vector. Omitted dimensions are zero."""

    calls: SafeNonNegInt | None = None
    llm_tokens: SafeNonNegInt | None = None
    usd_micros: SafeNonNegInt | None = None
    sandbox_cpu_ms: SafeNonNegInt | None = None
    wall_ms: SafeNonNegInt | None = None
    generations: SafeNonNegInt | None = None
    evaluations: SafeNonNegInt | None = None
    gpu_ms: SafeNonNegInt | None = None
    human_minutes: SafeNonNegInt | None = None
    holdout_queries: SafeNonNegInt | None = None

    @model_validator(mode="after")
    def _at_least_one_and_no_explicit_nulls(self) -> Budget:
        set_fields = self.model_fields_set
        if not set_fields:
            raise ValueError("Budget must specify at least one unit")
        for field in set_fields:
            if getattr(self, field) is None:
                raise ValueError(f"Budget dimension {field!r} must be an integer, not null")
        return self

    def as_dict(self) -> dict[str, int]:
        out: dict[str, int] = {}
        for unit in BUDGET_UNITS:
            if unit in self.model_fields_set:
                val = getattr(self, unit)
                assert isinstance(val, int)
                out[unit] = val
        return out

    @classmethod
    def from_dict(cls, values: dict[str, int]) -> Budget:
        return cls.model_validate(values)

    def to_wire_dict(self) -> dict[str, int]:
        return self.as_dict()


class ClaimBinding(WireModel):
    claim_id: Id
    claim_revision: Id
    run_id: Id
    operation_id: Id
    lock_digest: Digest
    result_digest: Digest
    sample_digest: Digest
    eval_digest: Digest
    slice_id: Id
    model_digest: Digest
    config_digest: Digest
    baseline_digest: Digest
    metric: Id
    value_decimal: DecimalStr
    unit: Id
    denominator: SafePosInt
    aggregation: Text256
    artifact_digest: Digest
    locator: Text1024


class StudyPromotion(WireModel):
    action: Literal["promote_to_new_study"]
    origin_study_id: Id
    origin_note_id: Id
    origin_rq_id: Id


# ---------- exploration.v1.json (14 root records) ----------


class Mission(WireModel):
    kind: Literal["Mission"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    scope_id: Id
    beneficiary: Text4096
    purpose: Text4096
    allowed_sources: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    deadline: UtcTime
    authorized_cap: Budget
    stop_actors: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    stop_conditions: Annotated[
        tuple[Text4096, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    policy_digest: Digest


class Signal(WireModel):
    kind: Literal["Signal"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    signal_id: Id
    source_id: Id
    source_digest: Digest
    slice_id: Id
    premise_digest: Digest
    signal_type: SignalType
    observation: Text4096
    observed_at: UtcTime


class SampleSet(WireModel):
    kind: Literal["SampleSet"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    sample_set_id: Id
    signal_ids: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    source_digests: Annotated[
        tuple[Digest, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    manifest_digest: Digest
    grouping_digest: Digest
    split_digest: Digest
    analysis_unit: Text128
    included_count: SafeNonNegInt
    excluded_count: SafeNonNegInt
    exclusion_log_digest: Digest
    frozen_at: UtcTime


class QuestionFrame(WireModel):
    kind: Literal["QuestionFrame"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    question_id: Id
    signal_ids: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    question: Text4096
    scope: Text4096
    decision_at_stake: Text4096
    nearest_precedent: Text4096 | None
    difference: Text4096
    competing_explanations: Annotated[
        tuple[Text4096, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]


class EvidenceRef(WireModel):
    kind: Literal["EvidenceRef"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    evidence_id: Id
    source_id: Id
    source_revision: Id
    artifact_digest: Digest
    locator: Text1024
    license: Text256
    family_id: Id
    stance: Literal["supports", "challenges", "context"]
    observation: Text4096
    captured_at: UtcTime
    anchor_digest: Digest | None
    claim_binding: ClaimBinding | None


class Hypothesis(WireModel):
    kind: Literal["Hypothesis"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    hypothesis_id: Id
    question_id: Id
    parent_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    statement: Text4096
    mechanism: Text4096
    prediction: Text4096
    falsifier: Text4096
    evidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    counterevidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    status: HypothesisStatus
    conditions: Annotated[tuple[Text4096, ...], AfterValidator(_validate_unique_tuple)]
    reason: Text4096


class ProbePlan(WireModel):
    kind: Literal["ProbePlan"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    plan_id: Id
    hypothesis_ids: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    sample_set_id: Id
    sample_digest: Digest
    eval_digest: Digest
    policy_digest: Digest
    recipe_digest: Digest
    baseline_digest: Digest
    controls: Annotated[tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)]
    analysis_digest: Digest
    decision_rule: Text4096
    stop_conditions: Annotated[
        tuple[Text4096, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    driver_id: Id
    seed: SafeNonNegInt
    worst_case: Budget
    expires_at: UtcTime


class ProbeResult(WireModel):
    kind: Literal["ProbeResult"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    task_id: Id
    run_id: Id
    lock_digest: Digest
    operation_id: Id
    pause_generation: SafeNonNegInt
    plan_id: Id
    sample_digest: Digest
    eval_digest: Digest
    policy_digest: Digest
    plan_digest: Digest
    outcome: ProbeOutcome
    verdict: Verdict
    result_digest: Digest | None
    evidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    counterevidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    actual: Budget
    limitations: Annotated[tuple[Text4096, ...], AfterValidator(_validate_unique_tuple)]
    finished_at: UtcTime


class ResearchBrief(WireModel):
    kind: Literal["ResearchBrief"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    brief_id: Id
    question_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    hypothesis_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    probe_result_digests: Annotated[tuple[Digest, ...], AfterValidator(_validate_unique_tuple)]
    evidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    counterevidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    conclusion: Text4096
    limitations: Annotated[tuple[Text4096, ...], AfterValidator(_validate_unique_tuple)]
    dissent: Annotated[tuple[Text4096, ...], AfterValidator(_validate_unique_tuple)]
    review_receipt_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    next_step: NextStep
    next_cost: Budget


class TargetProposal(WireModel):
    kind: Literal["TargetProposal"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    proposal_id: Id
    brief_digest: Digest
    objective: Text4096
    baseline_revision: Id
    write_scope: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    sample_digest: Digest
    eval_digest: Digest
    policy_digest: Digest
    plan_digest: Digest
    gate_version: Id
    independent_review_digest: Digest
    requested_cap: Budget
    recovery_ref: Id
    target_owner: Id
    eval_owner: Id


class DecisionReceipt(WireModel):
    kind: Literal["DecisionReceipt"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    branch_id: Id
    receipt_id: Id
    action: DecisionAction
    decision: DecisionOutcome
    actor: Id
    role: Id
    subject_digest: Digest
    semantic_digest: Digest
    auth_version: SafePosInt
    pause_generation: SafeNonNegInt
    lock_digest: Digest
    idempotency_key: Id
    reason: Text4096
    issued_at: UtcTime
    expires_at: UtcTime | None
    target_task_id: Id | None

    @model_validator(mode="after")
    def _check_decision_rules(self) -> DecisionReceipt:
        if self.decision == "approved" and self.expires_at is None:
            raise ValueError("approved DecisionReceipt requires non-null expires_at")
        if self.decision == "accepted":
            if self.action != "proposal.submit" or self.target_task_id is None:
                raise ValueError(
                    "accepted DecisionReceipt requires proposal.submit and target_task_id"
                )
        elif self.target_task_id is not None:
            raise ValueError("target_task_id must be null unless decision is accepted")
        return self


class Study(WireModel):
    kind: Literal["Study"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    study_id: Id
    work_id: Id
    branch_id: Id
    title: Text4096
    promotion: StudyPromotion | None = None

    @model_validator(mode="after")
    def _forbid_null_promotion(self) -> Study:
        if "promotion" in self.model_fields_set and self.promotion is None:
            raise ValueError("promotion must be omitted when absent, not null")
        return self


class ResearchQuestion(WireModel):
    kind: Literal["ResearchQuestion"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    study_id: Id
    branch_id: Id
    rq_id: Id
    parent_rq_id: Id | None = None
    question: Text4096
    role: ResearchQuestionRole
    status: ResearchQuestionStatus
    trunk_binding: TrunkBinding
    linked_hypotheses: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    promoted_study_id: Id | None = None

    @model_validator(mode="after")
    def _check_rq_rules(self) -> ResearchQuestion:
        if "parent_rq_id" in self.model_fields_set and self.parent_rq_id is None:
            raise ValueError("parent_rq_id must be omitted when absent, not null")
        if "promoted_study_id" in self.model_fields_set and self.promoted_study_id is None:
            raise ValueError("promoted_study_id must be omitted when absent, not null")
        if self.role == "derived":
            if self.parent_rq_id is None or self.trunk_binding != "side_branch":
                raise ValueError("derived ResearchQuestion requires parent_rq_id and side_branch")
        if self.status == "promoted_to_study":
            if self.promoted_study_id is None:
                raise ValueError("promoted_to_study requires promoted_study_id")
        elif self.promoted_study_id is not None:
            raise ValueError("promoted_study_id is only allowed when status is promoted_to_study")
        return self


class DiscoveryNote(WireModel):
    kind: Literal["DiscoveryNote"]
    root_id: Id
    mission_id: Id
    mission_version: SafePosInt
    study_id: Id
    note_id: Id
    origin_rq_id: Id
    origin_branch_id: Id
    origin_run_id: Id | None = None
    relation: DiscoveryRelation
    horizon: Horizon
    visibility_bucket: VisibilityBucket
    observation: Text4096
    evidence_ids: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]

    @model_validator(mode="after")
    def _check_note_rules(self) -> DiscoveryNote:
        if "origin_run_id" in self.model_fields_set and self.origin_run_id is None:
            raise ValueError("origin_run_id must be omitted when absent, not null")
        if self.visibility_bucket == "main_trunk":
            if self.horizon != "current_submission" or self.relation not in (
                "supports_trunk",
                "prerequisite",
                "negative_result",
            ):
                raise ValueError(
                    "main_trunk requires current_submission and supports_trunk/"
                "prerequisite/negative_result"
                )
        if self.relation == "long_term_seed":
            if self.visibility_bucket != "findings_vault" or self.horizon not in (
                "long_term_program",
                "archived",
            ):
                raise ValueError(
                    "long_term_seed requires findings_vault and long_term_program or archived"
                )
        if self.horizon == "archived" and self.visibility_bucket != "findings_vault":
            raise ValueError("archived notes require findings_vault visibility_bucket")
        return self


# ---------- composition-lock.v1.json (3 root records) ----------


class Window(WireModel):
    min_inclusive: Version
    max_exclusive: Version


class Interface(WireModel):
    id: Id
    major: SafePosInt


class Component(WireModel):
    id: Id
    version: Version


class Driver(WireModel):
    slot: Id
    component: Component


class Pin(WireModel):
    id: Id
    version: Version
    digest: Digest


class PinnedDriver(WireModel):
    slot: Id
    component: Pin


class ManifestRequirements(WireModel):
    kernel: Window
    wire: Annotated[
        tuple[Interface, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    spi: Annotated[
        tuple[Interface, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]


class Compatibility(WireModel):
    kernel: Window
    workflow: Window
    wire: Annotated[
        tuple[Interface, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    spi: Annotated[
        tuple[Interface, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    matrix_digest: Digest


class KitManifest(WireModel):
    kind: Literal["KitManifest"]
    kit: Component
    requires: ManifestRequirements
    workflow: Component
    policy: Component
    skill: Component
    drivers: Annotated[
        tuple[Driver, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    allow: Annotated[
        tuple[Capability, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    optional: Annotated[tuple[Capability, ...], AfterValidator(_validate_unique_tuple)]


class CompositionLock(WireModel):
    kind: Literal["CompositionLock"]
    manifest_digest: Digest
    kit: Pin
    kernel: Pin
    task_runtime: Pin
    workflow: Pin
    policy: Pin
    skill: Pin
    wire: Annotated[tuple[Pin, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)]
    spi: Annotated[tuple[Pin, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)]
    drivers: Annotated[
        tuple[PinnedDriver, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    environment_digest: Digest
    compatibility: Compatibility
    allow: Annotated[
        tuple[Capability, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    optional: Annotated[tuple[Capability, ...], AfterValidator(_validate_unique_tuple)]


class RunPin(WireModel):
    kind: Literal["RunPin"]
    scope_id: Id
    task_id: Id
    run_id: Id
    manifest_digest: Digest
    lock_digest: Digest
    pinned_at: UtcTime


# ---------- ref-bundle.v1.json (2 root records) ----------


class CellCoords(WireModel):
    row_id: Id
    column_id: Id


class BilingualPair(WireModel):
    pair_id: Id
    peer_target_id: Id
    peer_revision_id: Id
    peer_language: Id
    peer_projection_digest: Digest
    peer_location: tuple[Id, Id, SafeNonNegInt, SafeNonNegInt]
    peer_quote: Text8192


class AnchorFingerprint(WireModel):
    section_digest: Digest
    normalized_quote_digest: Digest
    prefix: Annotated[str, Field(max_length=128)]
    suffix: Annotated[str, Field(max_length=128)]


class RefAnchor(WireModel):
    kind: Literal["RefAnchor"]
    scope_id: Id
    work_id: Id
    anchor_digest: Digest
    short_hash: ShortHash
    display_label: DisplayLabel
    target_kind: TargetKind
    target_id: Id
    revision_id: Id
    artifact_digest: Digest
    projection_digest: Digest
    location: tuple[Id, Id, SafeNonNegInt, SafeNonNegInt]
    cell: CellCoords | None
    language: Id
    bilingual_pair: BilingualPair | None
    exact_quote: Text8192
    fingerprint: AnchorFingerprint

    @model_validator(mode="after")
    def _check_cell_rule(self) -> RefAnchor:
        if self.target_kind == "cell" and self.cell is None:
            raise ValueError("cell target_kind requires non-null cell coordinates")
        if self.target_kind != "cell" and self.cell is not None:
            raise ValueError("cell coordinates must be null unless target_kind is 'cell'")
        return self


class RefBundle(WireModel):
    kind: Literal["RefBundle"]
    scope_id: Id
    work_id: Id
    branch_id: Id
    bundle_id: Id
    version: SafePosInt
    previous_digest: Digest | None
    anchors: Annotated[
        tuple[RefAnchor, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    revision_comment: Text8192
    author: Id
    status: RefBundleStatus
    updated_at: UtcTime


# ---------- memory-rule.v1.json (2 root records) ----------


class ScopeSelector(WireModel):
    dimension: ScopeDimension
    value: Id

    @model_validator(mode="after")
    def _check_enum_dims(self) -> ScopeSelector:
        if self.dimension == "horizon" and self.value not in (
            "current_submission",
            "next_paper",
            "long_term_program",
            "archived",
        ):
            raise ValueError(f"Invalid horizon selector value: {self.value!r}")
        if self.dimension == "visibility_bucket" and self.value not in (
            "main_trunk",
            "side_branch",
            "findings_vault",
        ):
            raise ValueError(f"Invalid visibility_bucket selector value: {self.value!r}")
        return self


class InterventionSignal(WireModel):
    kind: Literal["InterventionSignal"]
    signal_id: Id
    scope_id: Id
    work_id: Id
    branch_id: Id
    actor: Id
    signal_type: InterventionSignalType
    content: Text8192
    source_digest: Digest
    bundle_digest: Digest | None
    scopes: Annotated[
        tuple[ScopeSelector, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    created_at: UtcTime

    @model_validator(mode="after")
    def _check_bundle_rule(self) -> InterventionSignal:
        if self.signal_type == "quote_comment" and self.bundle_digest is None:
            raise ValueError("quote_comment requires non-null bundle_digest")
        return self


class PreferenceRule(WireModel):
    kind: Literal["PreferenceRule"]
    scope_id: Id
    rule_id: Id
    version: SafePosInt
    previous_digest: Digest | None
    polarity: PreferencePolarity
    rule_statement: Text2048
    rationale: Text4096
    derived_from_signals: Annotated[
        tuple[Id, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    scopes: Annotated[
        tuple[ScopeSelector, ...], Field(min_length=1), AfterValidator(_validate_unique_tuple)
    ]
    status: PreferenceStatus
    conflicts_with: Annotated[tuple[Id, ...], AfterValidator(_validate_unique_tuple)]
    approved_by: Id | None
    updated_at: UtcTime

    @model_validator(mode="after")
    def _check_active_rule(self) -> PreferenceRule:
        if self.status == "active" and self.approved_by is None:
            raise ValueError("active PreferenceRule requires non-null approved_by")
        return self


# ---------- Record Registry ----------

RECORD_MODELS: dict[str, type[WireModel]] = {
    # exploration.v1.json (14)
    "Mission": Mission,
    "Signal": Signal,
    "SampleSet": SampleSet,
    "QuestionFrame": QuestionFrame,
    "EvidenceRef": EvidenceRef,
    "Hypothesis": Hypothesis,
    "ProbePlan": ProbePlan,
    "ProbeResult": ProbeResult,
    "ResearchBrief": ResearchBrief,
    "TargetProposal": TargetProposal,
    "DecisionReceipt": DecisionReceipt,
    "Study": Study,
    "ResearchQuestion": ResearchQuestion,
    "DiscoveryNote": DiscoveryNote,
    # composition-lock.v1.json (3)
    "KitManifest": KitManifest,
    "CompositionLock": CompositionLock,
    "RunPin": RunPin,
    # ref-bundle.v1.json (2)
    "RefAnchor": RefAnchor,
    "RefBundle": RefBundle,
    # memory-rule.v1.json (2)
    "InterventionSignal": InterventionSignal,
    "PreferenceRule": PreferenceRule,
}

ExplorationRecord = (
    Mission
    | Signal
    | SampleSet
    | QuestionFrame
    | EvidenceRef
    | Hypothesis
    | ProbePlan
    | ProbeResult
    | ResearchBrief
    | TargetProposal
    | DecisionReceipt
    | Study
    | ResearchQuestion
    | DiscoveryNote
)
CompositionRecord = KitManifest | CompositionLock | RunPin
RefRecord = RefAnchor | RefBundle
MemoryRecord = InterventionSignal | PreferenceRule
AnyResearchRecord = ExplorationRecord | CompositionRecord | RefRecord | MemoryRecord


def validate_record_json(raw: bytes | str) -> WireModel:
    """Parse strict JSON (no duplicate keys, no floats) and validate by 'kind'."""
    data = parse_strict_json(raw)
    if not isinstance(data, dict) or not isinstance(data.get("kind"), str):
        raise ValueError("Record must be a JSON object with a string 'kind' field")
    kind = cast(str, data["kind"])
    model_cls = RECORD_MODELS.get(kind)
    if model_cls is None:
        raise ValueError(f"Unknown record kind: {kind!r}")
    return model_cls.model_validate_json(raw)
