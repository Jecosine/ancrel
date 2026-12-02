"""Portable records and command inputs for a fenced, single-active-run task store."""

from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    NonNegativeInt,
    PositiveInt,
)

Identifier = Annotated[str, Field(min_length=1)]
Sha256 = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
JsonObject = dict[str, JsonValue]
TaskStatus = Literal[
    "draft", "queued", "running", "waiting_input", "cancelling", "succeeded", "failed", "cancelled"
]
EventKind = Literal[
    "state_changed",
    "progress",
    "delta",
    "artifact_emitted",
    "intervention_opened",
    "intervention_resolved",
    "terminal",
]
InterventionKind = Literal["question", "runtime_permission", "publish_approval"]


class WireModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, strict=True, populate_by_name=True)


class TaskRecord(WireModel):
    task_id: Identifier
    scope_id: Identifier
    task_type: Identifier
    status: TaskStatus
    active_run_id: Identifier | None
    last_event_seq: NonNegativeInt
    input_digest: Sha256
    trace_id: Identifier
    created_by: Identifier
    created_at: AwareDatetime
    updated_at: AwareDatetime


class RunRecord(WireModel):
    run_id: Identifier
    task_id: Identifier
    attempt: PositiveInt
    status: TaskStatus
    lease_owner: Identifier | None
    fence: NonNegativeInt
    lease_expires_at: AwareDatetime | None
    checkpoint_ref: Identifier | None
    error: JsonObject | None


class TaskEvent(WireModel):
    task_id: Identifier
    run_id: Identifier | None
    seq: PositiveInt
    type: EventKind
    payload: JsonObject
    dedup_key: Identifier | None
    correlation_id: Identifier
    created_at: AwareDatetime


class InterventionRecord(WireModel):
    intervention_id: Identifier
    task_id: Identifier
    run_id: Identifier
    fence: PositiveInt
    kind: InterventionKind
    target_revision: Identifier
    prompt: Identifier
    response_schema: JsonObject
    deadline_at: AwareDatetime
    status: Literal["pending", "answered", "expired", "cancelled"]
    response: JsonValue = None
    responded_by: Identifier | None = None


class IdempotencyContext(WireModel):
    scope_id: Identifier
    endpoint: Identifier
    idempotency_key: Identifier
    request_digest: Sha256


class IdempotencyRecord(IdempotencyContext):
    http_status: Annotated[int, Field(ge=100, le=599)]
    response_body: JsonObject
    created_at: AwareDatetime


class IdempotencyError(WireModel):
    code: Literal["IDEMPOTENCY_MISMATCH"]
    message: Identifier
    idempotency_key: Identifier
    stored_digest: Sha256
    request_digest: Sha256


class TaskReceipt(WireModel):
    schema_version: Literal[1] = 1
    scope_id: Identifier
    task_id: Identifier
    run_id: Identifier | None
    state: TaskStatus
    idempotency_key: Identifier | None
    result_digest: Sha256 | None


class CreateTaskRequest(WireModel):
    scope_id: Identifier
    task_type: Identifier
    payload: JsonObject
    created_by: Identifier
    trace_id: Identifier


class RunLease(WireModel):
    task_id: Identifier
    run_id: Identifier
    lease_owner: Identifier
    fence: PositiveInt


class TransitionCommand(RunLease):
    type: EventKind
    payload: JsonObject
    correlation_id: Identifier
    status: TaskStatus | None = None
    dedup_key: Identifier | None = None
    checkpoint_ref: Identifier | None = None
    receipt: IdempotencyRecord | None = None


class OpenInterventionRequest(RunLease):
    kind: InterventionKind
    target_revision: Identifier
    prompt: Identifier
    response_schema: JsonObject
    deadline_at: AwareDatetime
    correlation_id: Identifier


class RespondInterventionRequest(WireModel):
    intervention_id: Identifier
    target_revision: Identifier
    actor: Identifier
    response: JsonValue
    correlation_id: Identifier
    idempotency: IdempotencyContext


class RunOutcome(WireModel):
    status: Literal["succeeded", "failed", "cancelled", "waiting_input"]
    payload: JsonObject
