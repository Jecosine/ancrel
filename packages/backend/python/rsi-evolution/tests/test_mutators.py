import random

import pytest
from ancrel_rsi_evolution import CandidateNode, ModelProviderError, ModelRequest, MutationContext
from ancrel_rsi_evolution.mutators import CrossoverMutator, ReflectiveDiffMutator
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_task_runtime.models import JsonObject

pytest_plugins = ("evolution_fixtures",)


@pytest.mark.asyncio
async def test_reflection_and_structured_output(node: CandidateNode) -> None:
    captured = []

    def script(request: ModelRequest, rng: random.Random) -> JsonObject:
        captured.append(request)
        return {"rationale": "Address deadline", "full_payload": {"deadline": 7}}

    provider = OfflineStubProvider(4, script=script)
    mutator = ReflectiveDiffMutator(provider)
    bad = node.model_copy(update={"candidate_id": "bad", "failure_summary": "timeout"})
    ctx = MutationContext(
        operation_id="operation",
        parent=node,
        parent_payload={"deadline": 1},
        feedback="reduce wait",
        siblings=(bad,),
        sibling_payloads={"bad": {}},
        rng_seed=1,
    )
    result = await mutator.propose(ctx)
    assert result == await mutator.propose(ctx)
    assert len(captured) == 1 and captured[0].operation_id == "operation"
    assert all(word in captured[0].messages[-1].content for word in ("reduce wait", "timeout"))
    assert result.full_payload == {"deadline": 7} and result.model_usage
    malformed = ReflectiveDiffMutator(
        OfflineStubProvider(script=lambda r, g: {"rationale": "missing"})
    )
    with pytest.raises(ModelProviderError):
        await malformed.propose(ctx)


@pytest.mark.asyncio
async def test_crossover(node: CandidateNode) -> None:
    parent = node.model_copy(update={"is_pareto_frontier": True})
    other = parent.model_copy(update={"candidate_id": "other"})
    ctx = MutationContext(
        operation_id="cross",
        parent=parent,
        parent_payload={"a": 1},
        feedback="",
        siblings=(other,),
        sibling_payloads={"other": {"b": 2}},
        rng_seed=4,
    )
    result = await CrossoverMutator().propose(ctx)
    assert result.full_payload == {"a": 1, "b": 2} and result.additional_parent_ids == ("other",)
    with pytest.raises(ValueError):
        await CrossoverMutator().propose(ctx.model_copy(update={"siblings": ()}))
