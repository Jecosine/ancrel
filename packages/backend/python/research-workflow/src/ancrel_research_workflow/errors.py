"""Typed domain errors for ancrel-research-workflow."""


class ResearchWorkflowError(Exception):
    """Base error for workflow invariant rejections."""

    def __init__(self, message: str, *, reason: str = "WORKFLOW_ERROR") -> None:
        super().__init__(message)
        self.reason = reason


class InsufficientBudgetError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_INSUFFICIENT_BUDGET")


class PausedStaleGenerationError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_PAUSED_STALE_GENERATION")


class IdempotencyDriftError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_IDEMPOTENCY_KEY_PAYLOAD_DRIFT")


class ReconciliationRequiredError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_RECONCILIATION_REQUIRED")


class LeaseValidationError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_STALE_LEASE")


class ApprovalInvalidError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_APPROVAL_INVALID")


class CapabilityDeniedError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_CAPABILITY_DENIED")


class CompositionError(ResearchWorkflowError):
    def __init__(self, message: str, *, reason: str = "ERR_COMPOSITION_INVALID") -> None:
        super().__init__(message, reason=reason)


class ReferenceError_(ResearchWorkflowError):
    def __init__(self, message: str, *, reason: str = "ERR_REF_INVALID") -> None:
        super().__init__(message, reason=reason)


class ClaimProvenanceError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_CLAIM_PROVENANCE_MISMATCH")


class LineageError(ResearchWorkflowError):
    def __init__(self, message: str, *, reason: str = "ERR_LINEAGE_INVALID") -> None:
        super().__init__(message, reason=reason)


class PreferenceError(ResearchWorkflowError):
    def __init__(self, message: str, *, reason: str = "ERR_PREFERENCE_INVALID") -> None:
        super().__init__(message, reason=reason)


class SchemaValidationError(ResearchWorkflowError):
    def __init__(self, message: str) -> None:
        super().__init__(message, reason="ERR_SCHEMA_VALIDATION")
