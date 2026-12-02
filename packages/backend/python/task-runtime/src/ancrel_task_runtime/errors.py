"""Machine-readable failures shared by the task store and host transports."""

from typing import ClassVar

from .models import JsonObject


class TaskRuntimeError(Exception):
    code: ClassVar[str] = "TASK_FAILED"
    http_status: ClassVar[int] = 500

    def __init__(self, message: str, *, details: JsonObject | None = None) -> None:
        super().__init__(message)
        self.details: JsonObject = details if details is not None else {}


class StaleFenceError(TaskRuntimeError):
    code = "STALE_FENCE"
    http_status = 409


class IdempotencyMismatchError(TaskRuntimeError):
    code = "IDEMPOTENCY_MISMATCH"
    http_status = 409


class ActiveRunConflictError(TaskRuntimeError):
    code = "ACTIVE_RUN_CONFLICT"
    http_status = 409


class InvalidStateTransitionError(TaskRuntimeError):
    code = "INVALID_STATE_TRANSITION"
    http_status = 409


class InterventionExpiredError(TaskRuntimeError):
    code = "INTERVENTION_EXPIRED"
    http_status = 409


class TaskNotFoundError(TaskRuntimeError):
    code = "TASK_NOT_FOUND"
    http_status = 404
