"""Stable failures shared by evolution providers, evaluators and host transports."""

from ancrel_rsi_kernel.errors import KernelError
from ancrel_task_runtime.models import JsonObject


class EvolutionError(KernelError):
    retryable: bool = False


class BudgetExhaustedError(EvolutionError):
    code = "BUDGET_EXHAUSTED"
    http_status = 409


class HoldoutQueryLimitExceededError(EvolutionError):
    code = "HOLDOUT_QUERY_LIMIT_EXCEEDED"
    http_status = 409


class ImmutablePathViolationError(EvolutionError):
    code = "IMMUTABLE_PATH_VIOLATION"
    http_status = 409


class InvariantVetoedError(EvolutionError):
    code = "INVARIANT_VETOED"
    http_status = 422


class ModelProviderError(EvolutionError):
    """Use the existing envelope code for provider failures and mark transient errors explicitly."""

    code = "UNAVAILABLE"
    http_status = 503

    def __init__(
        self, message: str, *, retryable: bool = False, details: JsonObject | None = None
    ) -> None:
        super().__init__(message, details=details)
        self.retryable = retryable
