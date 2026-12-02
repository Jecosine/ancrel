import asyncio
import concurrent.futures
from pathlib import Path

import pytest
import yaml
from ancrel_rsi_kernel.errors import CapabilityUnauthorizedError, WritebackConflictHeldError
from ancrel_rsi_kernel.models import CommandContext, ExternalRevert
from ancrel_rsi_kernel.ports import AgentExecutor, CommitAdapter, DomainVerbPlugin, OntologyAdapter
from ancrel_rsi_kernel.ports.runtime import SessionBinding
from ancrel_rsi_kernel.storage import KernelDatabase
from ancrel_rsi_studio_template.adapters.commit import TARGET, WorkspaceFileCommitAdapter
from ancrel_rsi_studio_template.adapters.evidence import Profile, PromptEvidenceEvaluator
from ancrel_rsi_studio_template.adapters.ontology import (
    PromptOntologyAdapter,
    digest,
    initial_bundle,
    synthesize,
)
from ancrel_rsi_studio_template.adapters.verbs import PromptDomainVerbs
from ancrel_rsi_studio_template.commands import OfflineSandbox
from ancrel_rsi_studio_template.offline_agent import OfflinePromptAgentExecutor
from ancrel_task_runtime.errors import InvalidStateTransitionError


def test_ontology_roundtrip() -> None:
    adapter: OntologyAdapter = PromptOntologyAdapter()
    files = {
        "system.md": b"{{topic}}\r\n",
        "variables.yaml": b"topic: title",
        "rubric.yaml": b"criterion: verbatim",
    }
    base = adapter.normalize(files)
    canonical = adapter.serialize(base)
    assert yaml.safe_load(canonical) == base == adapter.deserialize(canonical)
    assert adapter.compute_digest(base) == digest(canonical)
    assert adapter.compute_diff(base, base).diff == ""
    candidate = {**base, "system.md": "Topic: {{topic}}\n"}
    assert adapter.compute_diff(base, candidate).diff == (
        "--- a/system.md\n+++ b/system.md\n@@ -1 +1 @@\n-{{topic}}\n+Topic: {{topic}}\n"
    )
    assert adapter.normalize({**files, "variables.yaml": b'{topic: "title"}'}) == base


@pytest.mark.parametrize(
    "name,value",
    [
        ("system.md", b"{{missing}}"),
        ("system.md", b"{{topic"),
        ("variables.yaml", b"topic: ["),
        ("rubric.yaml", b"[]"),
        ("system.md", b"\xff"),
    ],
)
def test_invalid_bundle(name: str, value: bytes) -> None:
    files = {
        "system.md": b"{{topic}}\n",
        "variables.yaml": b"topic: title",
        "rubric.yaml": b"criterion: literal",
    }
    with pytest.raises(ValueError):
        PromptOntologyAdapter().normalize({**files, name: value})


@pytest.mark.parametrize(
    "profile,expected",
    [("verified", "passed"), ("untrusted", "untrusted"), ("not_evaluated", "not_evaluated")],
)
@pytest.mark.asyncio
async def test_frozen_evidence(profile: Profile, expected: str) -> None:
    bundle = synthesize(initial_bundle())
    sha = PromptOntologyAdapter().compute_digest(bundle)
    adapter = PromptEvidenceEvaluator(lambda key: bundle, profile)
    suites = adapter.select_suites("support-summary", "draft-1")
    assert [len(s.case_ids) for s in suites] == [6, 4, 2]
    ctx = adapter.freeze_inputs(suites, sha)
    result = await adapter.evaluate(ctx, OfflineSandbox())
    assert result == await adapter.evaluate(ctx, OfflineSandbox())
    assert result.unique_case_count == 12
    assert {o.case_id for o in result.outcomes} == {i for s in suites for i in s.case_ids}
    assert result.verdict == expected
    assert all(o.verdict == expected for o in result.outcomes)
    assert all(t.coverage == (0 if profile == "not_evaluated" else 1) for t in result.tiers)


@pytest.mark.asyncio
async def test_verbs_and_baseline_failures() -> None:
    verbs: DomainVerbPlugin = PromptDomainVerbs()
    names = [s.name for s in verbs.describe_verbs()]
    ctx = CommandContext(
        command_id="cmd",
        trace_id="trace",
        scope_id="support-summary",
        actor="agent",
        capabilities=names,
        idempotency_key=None,
        base_revision=None,
    )
    bundle = initial_bundle()
    assert (await verbs.handle("prompt.lint_variables", ctx, {"bundle": bundle})) == {
        "violations": []
    }
    assert (await verbs.handle("prompt.inspect_rubric", ctx, {"bundle": bundle}))[
        "rubric"
    ] == bundle["rubric.yaml"]
    assert (await verbs.handle("prompt.synthesize_candidate", ctx, {"bundle": bundle}))[
        "bundle"
    ] == synthesize(bundle)
    with pytest.raises(CapabilityUnauthorizedError):
        await verbs.handle(
            names[0], ctx.model_copy(update={"capabilities": []}), {"bundle": bundle}
        )
    evaluator = PromptEvidenceEvaluator(lambda key: bundle)
    suites = evaluator.select_suites(ctx.scope_id, "draft")
    frozen = evaluator.freeze_inputs(suites, PromptOntologyAdapter().compute_digest(bundle))
    result = await evaluator.evaluate(frozen, OfflineSandbox())
    assert result.verdict == "failed"
    assert [o.case_id for o in result.outcomes if o.verdict == "failed"] == suites[0].case_ids


def test_unified_patch_is_bound_to_source_and_line_ends() -> None:
    adapter = PromptOntologyAdapter()
    base = initial_bundle()
    proposed = {
        **synthesize(base),
        "rubric.yaml": {"length": "Keep the summary brief."},
        "system.md": "{{topic}}\n{{status}}\n{{next_step}}",
    }
    patch = adapter.compute_diff(base, proposed)
    assert "\\ No newline at end of file" in patch.diff
    assert adapter.apply_patch(base, patch) == proposed
    with pytest.raises(ValueError, match="does not match"):
        adapter.apply_patch({**base, "system.md": "changed"}, patch)


def test_atomic_condition_and_revert(tmp_path: Path) -> None:
    adapter: CommitAdapter = WorkspaceFileCommitAdapter(tmp_path)
    before = adapter.apply_conditional(TARGET, digest(b""), b"old")

    def writer(material: bytes) -> bool:
        try:
            adapter.apply_conditional(TARGET, before.post_digest, material)
        except WritebackConflictHeldError:
            return False
        return True

    with concurrent.futures.ThreadPoolExecutor() as pool:
        assert sorted(pool.map(writer, [b"one", b"two"])) == [False, True]
    current = adapter.inspect_target(TARGET).digest
    req = ExternalRevert(
        kind="external_revert",
        release_id="release",
        actor="reviewer",
        target_uri=TARGET,
        expected_target_digest=current,
    )
    assert adapter.revert_external(req, b"old").post_digest == before.post_digest
    assert adapter.verify_applied(TARGET, before.post_digest)
    assert list((tmp_path / "prompts").iterdir()) == [tmp_path / TARGET]
    with pytest.raises(ValueError):
        adapter.inspect_target("../outside")


@pytest.mark.asyncio
async def test_offline_transport_reconciles_without_resending(tmp_path: Path) -> None:
    agent = OfflinePromptAgentExecutor(data_dir=tmp_path, simulate_delivery_unknown=True)
    executor: AgentExecutor = agent
    binding = SessionBinding(scope_id="scope", actor="agent", draft_id="draft", task_id="task")
    session = await executor.start_session(binding)
    assert executor.capabilities().resume
    assert await executor.send_turn(session, "op1", "question") == "delivery_unknown"
    assert await executor.reconcile_operation(session, "op1") == "delivered"
    assert await executor.reconcile_operation(session, "missing") == "not_delivered"
    assert await executor.send_turn(session, "op1", "question") == "delivered"
    assert agent.sessions[session].waiting
    await executor.interrupt(session)
    with pytest.raises(InvalidStateTransitionError):
        await executor.send_turn(session, "op2", "continue")
    await executor.attach_session(session)
    await agent.deliver(session, "op2", "continue")
    assert not agent.sessions[session].waiting
    prompt = PromptOntologyAdapter().serialize(initial_bundle()).decode()
    await asyncio.gather(
        agent.deliver(session, "op3", prompt), agent.deliver(session, "op3", prompt)
    )
    assert agent.sessions[session].candidate == synthesize(initial_bundle())


@pytest.mark.asyncio
async def test_unknown_delivery_survives_reopening_workspace(tmp_path: Path) -> None:
    path = tmp_path / "kernel.sqlite3"
    binding = SessionBinding(scope_id="scope", actor="agent", draft_id="draft", task_id="task")
    agent = OfflinePromptAgentExecutor(KernelDatabase(path), simulate_delivery_unknown=True)
    session = await agent.start_session(binding)
    assert await agent.send_turn(session, "op1", "question") == "delivery_unknown"
    del agent  # KernelDatabase closes its connection at each transaction boundary.

    fresh = OfflinePromptAgentExecutor(KernelDatabase(path))
    assert await fresh.reconcile_operation(session, "op1") == "delivered"
    assert await fresh.start_session(binding) == session
    assert await fresh.send_turn(session, "op1", "question") == "delivered"
    with pytest.raises(ValueError, match="another turn"):
        await fresh.send_turn(session, "op1", "continue")
    assert await fresh.send_turn(session, "op2", "continue") == "delivered"
    other = await fresh.start_session(binding.model_copy(update={"task_id": "another"}))
    assert await fresh.reconcile_operation(other, "op1") == "not_delivered"
