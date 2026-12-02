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
    code = "SANDBOX_CAPABILITY_UNAVAILABLE"
    http_status = 503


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
