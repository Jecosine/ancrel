import json
from pathlib import Path
from random import Random

import pytest
from ancrel_rsi_evolution.code_mutators import ParameterTuningMutator, ProfileGuidedCodeMutator
from ancrel_rsi_evolution.code_ontology import ScopedCodeOntologyAdapter
from ancrel_rsi_evolution.errors import ImmutablePathViolationError
from ancrel_rsi_evolution.models import (
    CandidateNode,
    CascadeTierOutcome,
    CodeMutatorContext,
    CounterexampleTrace,
    HoldoutResult,
    ModelRequest,
    MutationContext,
    ProfileHotspot,
    ScopedCodePolicy,
)
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_task_runtime.models import JsonObject

pytest_plugins = ("evolution_fixtures",)


@pytest.mark.asyncio
async def test_development_only_prompt_mutable_result_and_replay(
    tmp_path: Path, node: CandidateNode
) -> None:
    locked = "hidden-verifier-source"
    (tmp_path / "check").write_text(locked)
    policy = ScopedCodePolicy(
        mutable_globs=("src/*.py",),
        immutable_globs=("check",),
        immutable_manifest_sha256=ScopedCodeOntologyAdapter.immutable_manifest(
            tmp_path, ("check",)
        ),
    )
    ontology = ScopedCodeOntologyAdapter.from_workspace(tmp_path, policy=policy)
    hot = ProfileHotspot(path="src/a.py", function="solve", calls=9, cpu_seconds=0.2)
    trace = CounterexampleTrace(
        case_id="dev-case", summary="Missing job", invariant_name="completeness"
    )
    tiers = (
        CascadeTierOutcome(
            tier="tier0_invariants",
            trust_level="verified",
            verdict="failed",
            counterexamples=(trace,),
            duration_ms=1,
        ),
        CascadeTierOutcome(
            tier="tier1_dev_benchmark",
            trust_level="verified",
            verdict="passed",
            duration_ms=3,
            bottleneck_profile={"hotspots": [hot.model_dump(mode="json")]},
        ),
        CascadeTierOutcome(
            tier="tier2_sealed_holdout",
            trust_level="verified",
            verdict="passed",
            duration_ms=10,
            sealed_summary=HoldoutResult(
                candidate_digest=node.artifact_sha256,
                holdout_window_id="sealed-sentinel",
                sample_count=4,
                verdict="passed",
                objectives=(),
                comparisons=(),
            ),
        ),
    )
    ctx = MutationContext(
        operation_id="op",
        parent=node.model_copy(update={"tier_outcomes": tiers}),
        parent_payload={"src/a.py": "a=1", "check": locked},
        feedback="dev only",
        rng_seed=10,
    )
    calls = []

    def propose(request: ModelRequest, rng: Random) -> JsonObject:
        calls.append(request.operation_id)
        return {"rationale": "Change parameter", "full_payload": {"src/a.py": "a=2"}}

    mutator = ProfileGuidedCodeMutator(OfflineStubProvider(script=propose), ontology=ontology)
    enriched = mutator.enrich(ctx)
    assert enriched.hotspots == (hot,) and enriched.counterexamples == (trace,)
    request = mutator.prepare_request(ctx)
    data = json.loads(request.messages[-1].content)
    assert data["hotspots"] == [hot.model_dump()] and data["counterexamples"] == [
        trace.model_dump()
    ]
    assert (
        "sealed-sentinel" not in request.model_dump_json()
        and locked not in request.model_dump_json()
    )
    proposal = await mutator.propose(ctx)
    assert proposal.full_payload == {"src/a.py": "a=2", "check": locked}
    assert proposal.model_usage and proposal.model_usage.prompt_tokens > 0
    assert await mutator.propose(ctx) == proposal and calls == ["op"]
    for bad in ({"check": "changed"}, {"src/a.py": "import subprocess"}):
        provider = OfflineStubProvider(
            script=lambda req, rng, payload=bad: {"full_payload": payload, "rationale": "change"}
        )
        with pytest.raises(ImmutablePathViolationError):
            await ProfileGuidedCodeMutator(provider, ontology=ontology).propose(ctx)


@pytest.mark.asyncio
async def test_parameter_specs_and_seeded_coordinate_search(node: CandidateNode) -> None:
    source = '{"limit":4,"weight":0.5,"tag":"keep"}'
    ctx = CodeMutatorContext(
        operation_id="tune",
        parent=node,
        parent_payload={"settings.json": source, "src.py": "# unchanged"},
        feedback="",
        rng_seed=10,
        parameter_specs={"limit": (4, 8), "weight": (0.25, 0.5)},
    )
    mutator = ParameterTuningMutator(parameter_path="settings.json")
    proposal = await mutator.propose(ctx)
    assert await mutator.propose(ctx) == proposal and proposal.model_usage is None
    plain = MutationContext.model_validate(
        ctx.model_dump(exclude={"hotspots", "counterexamples", "parameter_specs"})
    )
    assert (
        await ParameterTuningMutator(
            parameter_path="settings.json", parameter_specs=ctx.parameter_specs
        ).propose(plain)
        == proposal
    )
    assert proposal.full_payload and proposal.full_payload["src.py"] == "# unchanged"
    params = json.loads(str(proposal.full_payload["settings.json"]))
    assert (
        params["tag"] == "keep" and sum(params[k] != v for k, v in json.loads(source).items()) == 1
    )
    with pytest.raises(ValueError, match="no alternative"):
        await mutator.propose(ctx.model_copy(update={"parameter_specs": {"limit": (4,)}}))
