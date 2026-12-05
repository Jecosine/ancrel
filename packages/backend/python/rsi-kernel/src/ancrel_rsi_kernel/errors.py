"""Stable error codes for command, CLI and HTTP adapters."""

from ancrel_task_runtime.errors import TaskRuntimeError


class KernelError(TaskRuntimeError):
    code = "KERNEL_ERROR"


class RevisionConflictError(KernelError):
    code = "REVISION_CONFLICT"
    http_status = 409


class PreviewExpiredError(KernelError):
    code = "PREVIEW_EXPIRED"
    http_status = 409


class SandboxCapabilityUnavailableError(KernelError):
    """Required isolation or resource enforcement is unavailable before dispatch."""

    code = "SANDBOX_CAPABILITY_UNAVAILABLE"
    http_status = 503
    retryable = True


class EvolutionError(KernelError):
    """Shared base for evolution failures crossing kernel and host boundaries."""

    retryable: bool = False


class ImmutablePathViolationError(EvolutionError):
    code = "IMMUTABLE_PATH_VIOLATION"
    http_status = 409


class BudgetExhaustedError(EvolutionError):
    code = "BUDGET_EXHAUSTED"
    http_status = 409


class HoldoutQueryLimitExceededError(EvolutionError):
    code = "HOLDOUT_QUERY_LIMIT_EXCEEDED"
    http_status = 409


class InvariantVetoedError(EvolutionError):
    code = "INVARIANT_VETOED"
    http_status = 422


class ExternalDraftModifiedError(KernelError):
    code = "EXTERNAL_DRAFT_MODIFIED"
    http_status = 409


class WritebackConflictHeldError(KernelError):
    code = "WRITEBACK_CONFLICT_HELD"
    http_status = 409


class UnverifiedReleaseBlockedError(KernelError):
    code = "UNVERIFIED_RELEASE_BLOCKED"
    http_status = 409


class CapabilityUnauthorizedError(KernelError):
    code = "CAPABILITY_UNAUTHORIZED"
    http_status = 403


class HumanApprovalRequiredError(KernelError):
    code = "HUMAN_APPROVAL_REQUIRED"
    http_status = 403


class DeliveryUnknownError(KernelError):
    code = "DELIVERY_UNKNOWN"
    http_status = 503
