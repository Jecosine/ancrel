"""Stable failures shared by evolution providers, evaluators and host transports."""

from ancrel_rsi_kernel.errors import (
    BudgetExhaustedError,
    EvolutionError,
    HoldoutQueryLimitExceededError,
    ImmutablePathViolationError,
    InvariantVetoedError,
    KernelError,
)
from ancrel_task_runtime.models import JsonObject

__all__ = [
    "BudgetExhaustedError",
    "EvolutionError",
    "HoldoutQueryLimitExceededError",
    "ImmutablePathViolationError",
    "InvariantVetoedError",
    "KernelError",
    "ModelProviderError",
]


class ModelProviderError(EvolutionError):
    """Use the existing envelope code for provider failures and mark transient errors explicitly."""

    code = "UNAVAILABLE"
    http_status = 503

    def __init__(
        self, message: str, *, retryable: bool = False, details: JsonObject | None = None
    ) -> None:
        super().__init__(message, details=details)
        self.retryable = retryable
