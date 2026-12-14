from unittest.mock import AsyncMock, Mock

import pytest
from ancrel_rsi_kernel.errors import RevisionConflictError, UnverifiedReleaseBlockedError
from ancrel_rsi_kernel.evaluation import DEFAULT_TIERS, EvalGate
from ancrel_rsi_kernel.models import EvaluationSuite, ExternalRevert, PerCaseOutcome, Verdict
from ancrel_rsi_kernel.ports import RolloutAdapter
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.rollout import InMemoryRolloutAdapter
from ancrel_rsi_kernel.storage import InvalidRequestError, digest
from kernel_fixtures import BASE, CANDIDATE, Services

SOLVER = ("tier0_invariants", "tier1_dev_benchmark", "tier2_sealed_holdout")


@pytest.mark.asyncio
@pytest.mark.parametrize("order", [DEFAULT_TIERS, SOLVER])
@pytest.mark.parametrize("verdict", ["passed", "failed", "not_evaluated", "untrusted"])
async def test_configured_tiers_through_release(
    host: Services, order: tuple[str, ...], verdict: Verdict
) -> None:
    gate = EvalGate() if order == DEFAULT_TIERS else EvalGate(order)
    suites = [EvaluationSuite(suite_id=t, tier=t, case_ids=[t]) for t in reversed(order)]
    frozen = gate.freeze_inputs(suites, digest(CANDIDATE))
    assert frozen == EvalGate.freeze_inputs(suites, digest(CANDIDATE), tier_order=order)
    assert tuple(s.tier for s in frozen.suites) == order
    outcomes = [
        PerCaseOutcome(case_id=t, verdict="passed", trust_level="verified", violations=[])
        for t in order
    ]
    outcomes[-1] = PerCaseOutcome(
        case_id=order[-1],
        verdict=verdict,
        trust_level={"untrusted": "untrusted", "not_evaluated": "none"}.get(verdict, "verified"),
        violations=[],
    )
    evidence = Mock()
    evidence.select_suites.return_value = suites
    evidence.freeze_inputs.side_effect = gate.freeze_inputs
    evaluator = AsyncMock()
    evaluator.evaluate.return_value = gate.summarize(frozen, outcomes)
    run = await gate.evaluate("demo", "draft", digest(CANDIDATE), evidence, evaluator, Mock())
    assert run.verdict == verdict and tuple(t.tier for t in run.tiers) == order
    manager = ReleasePreviewManager(host.journal, tier_order=order)
    base = host.drafts.accepted("demo").revision_id
    preview = manager.create(
        scope_id="demo",
        base_revision=base,
        material=CANDIDATE,
        evaluation=run,
        diff=host.codec.compute_diff(
            host.codec.deserialize(BASE), host.codec.deserialize(CANDIDATE)
        ),
        target_uri="summaries/current.txt",
    )
    ctx = host.context(base)
    if verdict == "passed":
        manager.submit(preview.preview_id, material=CANDIDATE, ctx=ctx, reason="reviewed")
    else:
        with pytest.raises(UnverifiedReleaseBlockedError):
            manager.submit(
                preview.preview_id,
                material=CANDIDATE,
                ctx=ctx,
                reason="reviewed",
                ack_unverified=True,
            )
        assert host.target.path.read_bytes() == BASE


@pytest.mark.asyncio
async def test_rollout_routes_and_material_are_independent() -> None:
    adapter: RolloutAdapter = InMemoryRolloutAdapter({"target": BASE})
    previous, candidate = digest(BASE), digest(CANDIDATE)
    shadow = await adapter.start_shadow("target", candidate, "window")
    assert shadow.active_digest == previous and shadow.phase == "shadow"
    assert await adapter.start_shadow("target", candidate, "window") == shadow
    key = shadow.rollout_id
    assert (await adapter.record_shadow_observation(key, {})).verdict == "passed"
    report = await adapter.record_shadow_observation(
        key, {"diverged": True, "invariant_violations": ["capacity"]}
    )
    assert (report.verdict, report.sample_count, report.divergence_rate) == ("failed", 2, 0.5)
    assert report.invariant_violations == ("capacity",)
    with pytest.raises(InvalidRequestError):
        await adapter.record_shadow_observation(key, {"diverged": "yes"})
    assert (await adapter.promote_canary(key, 0.1)).phase == "canary"
    with pytest.raises(RevisionConflictError):
        await adapter.promote_canary(key, 0.05)
    assert (await adapter.promote_canary(key, 1)).phase == "promoted"
    assert adapter.inspect_target("target").digest == previous
    assert adapter.apply_conditional("target", previous, CANDIDATE).post_digest == candidate
    with pytest.raises(RevisionConflictError):
        adapter.apply_conditional("target", previous, b"stale")
    restored = await adapter.rollback_rollout(key, "operator requested rollback")
    assert await adapter.get_state(key) == restored
    assert (restored.phase, restored.active_digest, restored.traffic_ratio) == (
        "rolled_back",
        previous,
        0,
    )
    assert adapter.verify_applied("target", candidate) and adapter.supports_external_revert
    request = ExternalRevert(
        kind="external_revert",
        release_id="released",
        actor="human",
        target_uri="target",
        expected_target_digest=candidate,
    )
    assert adapter.revert_external(request, BASE).post_digest == previous
