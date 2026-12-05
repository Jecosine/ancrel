"""Fenced reservations. An estimate is a resource ceiling for the external worker."""

from decimal import Decimal
from threading import RLock

from ancrel_task_runtime.errors import IdempotencyMismatchError, StaleFenceError

from .errors import BudgetExhaustedError
from .models import BudgetLimits, BudgetOperation, BudgetSnapshot, BudgetUsage


def usage(
    *,
    tokens: int = 0,
    cost: float = 0,
    cpu: float = 0,
    wall: float = 0,
    generations: int = 0,
    evaluations: int = 0,
) -> BudgetUsage:
    return BudgetUsage(
        consumed_llm_tokens=tokens,
        consumed_cost_usd=cost,
        consumed_sandbox_cpu_seconds=cpu,
        consumed_wall_clock_seconds=wall,
        consumed_generations=generations,
        consumed_evaluations=evaluations,
    )


def total(*parts: BudgetUsage) -> BudgetUsage:
    # Decimal addition preserves inclusive decimal currency ceilings (e.g. .1 + .2).
    values = {}
    for name in BudgetUsage.model_fields:
        numbers = [getattr(part, name) for part in parts]
        value = sum((Decimal(str(v)) for v in numbers), Decimal(0))
        values[name] = (
            int(value) if name.endswith(("tokens", "generations", "evaluations")) else float(value)
        )
    return BudgetUsage.model_validate(values)


class BudgetController:
    def __init__(self, experiment_id: str, limits: BudgetLimits) -> None:
        self.experiment_id = experiment_id
        self.limits = limits
        self._operations: dict[str, BudgetOperation] = {}
        self._lock = RLock()
        self._fence = 0

    def _check_fence(self, fence_token: int) -> None:
        if fence_token < max(1, self._fence):
            raise StaleFenceError("Budget writer lost its lease")

    def reserve(self, operation_id: str, estimate: BudgetUsage, *, fence_token: int) -> None:
        with self._lock:
            self._check_fence(fence_token)
            previous = self._operations.get(operation_id)
            if previous is not None:
                if previous.reserved != estimate:
                    raise IdempotencyMismatchError("Reservation differs from its receipt")
                operation = previous.model_copy(update={"fence_token": fence_token})
            else:
                if not total(self.usage(), estimate).fits(self.limits):
                    raise BudgetExhaustedError("Reservation exceeds the remaining budget")
                operation = BudgetOperation(
                    operation_id=operation_id,
                    fence_token=fence_token,
                    reserved=estimate,
                    actual=None,
                )
            self._operations[operation_id] = operation
            self._fence = fence_token

    def commit(self, operation_id: str, actual: BudgetUsage, *, fence_token: int) -> None:
        with self._lock:
            self._check_fence(fence_token)
            operation = self._operations[operation_id]
            if operation.actual is not None and operation.actual != actual:
                raise IdempotencyMismatchError("Actual usage differs from its receipt")
            if any(
                getattr(actual, name) > getattr(operation.reserved, name)
                for name in BudgetUsage.model_fields
            ):
                raise BudgetExhaustedError("Worker exceeded its reserved ceiling")
            self._operations[operation_id] = operation.model_copy(
                update={"actual": actual, "fence_token": fence_token}
            )
            self._fence = fence_token

    def exhausted(self) -> bool:
        with self._lock:
            used = self.usage().model_dump()
            return any(
                used[name.replace("max_", "consumed_")] >= limit
                for name, limit in self.limits.model_dump().items()
            )

    def usage(self) -> BudgetUsage:
        with self._lock:
            return total(*(op.actual or op.reserved for op in self._operations.values()))

    def snapshot(self) -> BudgetSnapshot:
        with self._lock:
            return BudgetSnapshot(
                experiment_id=self.experiment_id,
                limits=self.limits,
                operations=tuple(self._operations.values()),
            )

    def restore(self, snapshot: BudgetSnapshot) -> None:
        with self._lock:
            if snapshot.experiment_id != self.experiment_id or snapshot.limits != self.limits:
                raise ValueError("Budget checkpoint belongs to different frozen inputs")
            if self._operations and self.snapshot() != snapshot:
                raise ValueError("Restore requires a fresh ledger")
            operations: dict[str, BudgetOperation] = {}
            for op in snapshot.operations:
                if op.operation_id in operations:
                    raise ValueError("Duplicate budget receipt")
                # Original reservation order need not match fence renewal order.
                if op.actual and any(
                    getattr(op.actual, n) > getattr(op.reserved, n)
                    for n in BudgetUsage.model_fields
                ):
                    raise ValueError("Invalid budget receipt")
                operations[op.operation_id] = op
            if not total(*(op.actual or op.reserved for op in operations.values())).fits(
                self.limits
            ):
                raise BudgetExhaustedError("Checkpoint exceeds budget")
            self._operations = operations
            self._fence = max((op.fence_token for op in snapshot.operations), default=0)
