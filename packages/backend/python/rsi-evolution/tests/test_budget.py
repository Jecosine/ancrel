from concurrent.futures import ThreadPoolExecutor

import pytest
from ancrel_rsi_evolution import BudgetExhaustedError, BudgetLimits, BudgetSnapshot
from ancrel_rsi_evolution.budget import BudgetController, usage
from ancrel_task_runtime.errors import IdempotencyMismatchError, StaleFenceError

pytest_plugins = ("evolution_fixtures",)


@pytest.mark.parametrize(
    ("dimension", "ceiling"),
    [
        ("tokens", 10),
        ("cost", 0.3),
        ("cpu", 5),
        ("wall", 5),
        ("generations", 2),
        ("evaluations", 4),
    ],
)
def test_every_ceiling(dimension: str, ceiling: float, limits: BudgetLimits) -> None:
    controller = BudgetController("exp", limits)
    estimate = usage(**{dimension: ceiling})
    controller.reserve("a", estimate, fence_token=1)
    assert controller.exhausted()
    with pytest.raises(BudgetExhaustedError):
        controller.reserve("b", usage(**{dimension: 1}), fence_token=1)
    controller.commit("a", usage(), fence_token=1)
    assert controller.usage() == usage()


def test_replay_fencing_and_restore(limits: BudgetLimits) -> None:
    budget = BudgetController("exp", limits)
    budget.reserve("a", usage(tokens=7, cost=0.1), fence_token=1)
    budget.commit("a", usage(tokens=5, cost=0.1), fence_token=1)
    budget.reserve("b", usage(tokens=5, cost=0.2), fence_token=1)
    clone = BudgetController("exp", limits)
    snap = budget.snapshot()
    clone.restore(BudgetSnapshot.model_validate_json(snap.model_dump_json()))
    clone.reserve("b", usage(tokens=5, cost=0.2), fence_token=2)
    clone.commit("a", usage(tokens=5, cost=0.1), fence_token=2)
    assert clone.usage() == usage(tokens=10, cost=0.3)
    with pytest.raises(StaleFenceError):
        clone.commit("b", usage(), fence_token=1)
    with pytest.raises(BudgetExhaustedError):
        clone.commit("b", usage(tokens=6), fence_token=2)
    with pytest.raises(IdempotencyMismatchError):
        clone.reserve("a", usage(), fence_token=2)
    with pytest.raises(ValueError):
        clone.restore(snap.model_copy(update={"operations": snap.operations * 2}))


def test_concurrent_reservations(limits: BudgetLimits) -> None:
    budget = BudgetController("exp", limits)

    def reserve(n: int) -> bool:
        try:
            budget.reserve(str(n), usage(tokens=1), fence_token=1)
        except BudgetExhaustedError:
            return False
        return True

    with ThreadPoolExecutor(8) as pool:
        assert sum(pool.map(reserve, range(50))) == 10
    assert budget.usage().fits(limits)
