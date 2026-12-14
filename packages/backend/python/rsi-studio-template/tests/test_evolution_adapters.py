import ast
import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution.errors import InvariantVetoedError
from ancrel_rsi_evolution.models import MutationProposal
from ancrel_rsi_evolution.ports import CandidateEvaluator, EvolutionCandidateCodec
from ancrel_rsi_kernel.ports.runtime import SessionBinding
from ancrel_rsi_studio_template import commands, durable_tasks
from ancrel_rsi_studio_template.adapters.evidence import CASES
from ancrel_rsi_studio_template.adapters.evolution import (
    PromptCandidateCodec,
    PromptDevEvaluator,
    SummaryCase,
)
from ancrel_rsi_studio_template.adapters.ontology import initial_bundle, synthesize
from ancrel_rsi_studio_template.app import create_app
from ancrel_rsi_studio_template.offline_agent import OfflinePromptAgentExecutor
from ancrel_rsi_studio_template.preview_runtime import PreviewRuntime
from ancrel_task_runtime.models import JsonObject
from fastapi.testclient import TestClient

from test_support import copy_example


@pytest.mark.asyncio
async def test_turn_returns_its_own_proposal_after_reopening(tmp_path: Path) -> None:
    agent = OfflinePromptAgentExecutor(data_dir=tmp_path, simulate_delivery_unknown=True)
    session = await agent.start_session(
        SessionBinding(scope_id="scope", actor="agent", draft_id="draft", task_id="task")
    )
    original = initial_bundle()
    first = await agent.propose(session, "one", original)
    second = await agent.propose(session, "two", {**original, "system.md": "Changed"})
    assert first == synthesize(original) and first != second
    fresh = OfflinePromptAgentExecutor(data_dir=tmp_path)
    assert await fresh.propose(session, "one", original) == first
    with pytest.raises(ValueError, match="another turn"):
        await fresh.propose(session, "one", second)


def test_task_hosts_use_proposal_boundary() -> None:
    for module in (commands, durable_tasks):
        tree = ast.parse(Path(module.__file__).read_text())
        assert all(n.attr != "sessions" for n in ast.walk(tree) if isinstance(n, ast.Attribute))


@pytest.mark.parametrize("durable", [False, True])
def test_host_consumes_returned_bundle(tmp_path: Path, durable: bool) -> None:
    class AlternateAgent(OfflinePromptAgentExecutor):
        async def propose(
            self, session_id: str, operation_id: str, bundle: JsonObject
        ) -> JsonObject:
            return {**bundle, "system.md": "Alternate proposal for {{topic}}"}

    runtime = None if durable else PreviewRuntime()
    app = create_app(
        workspace=tmp_path,
        agent=AlternateAgent(data_dir=tmp_path),
        store=runtime,
        event_log=runtime,
        notifier=runtime,
    )
    with TestClient(app) as client:
        draft = client.post("/api/v1/drafts", json={}).json()
        result = client.post("/api/v1/evals", json={"draft_id": draft["draft_id"]})
        assert result.status_code == 200
        assert result.json()["suggested_bundle"]["system.md"] == "Alternate proposal for {{topic}}"
        assert result.json()["evaluation"]["candidate_digest"] == draft["content_sha256"]


@pytest.mark.asyncio
async def test_synthetic_split_and_exact_match(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sealed = copy_example("be.rsi-studio-template/sealed_holdout", tmp_path / "sealed")
    sentinel = json.loads((sealed / "manifest.json").read_bytes())["sentinel"]
    hidden = [
        SummaryCase.model_validate_json(line)
        for line in (sealed / "cases.jsonl").read_bytes().splitlines()
    ]
    package = Path(commands.__file__).parent
    assert not sealed.is_relative_to(package)
    assert not list(package.rglob("sealed_holdout"))
    original_read = Path.read_bytes

    def read_dev_only(path: Path) -> bytes:
        assert not path.resolve().is_relative_to(sealed)
        return original_read(path)

    monkeypatch.setattr(Path, "read_bytes", read_dev_only)

    codec = PromptCandidateCodec(tmp_path)
    dev = PromptDevEvaluator(codec)
    assert len(CASES) == 12 and len(dev.cases) >= 24
    assert len({c.case_id for c in dev.cases}) == len(dev.cases)
    assert {c.case_id for c in dev.cases}.isdisjoint(c.case_id for c in hidden)
    assert {c.expected for c in dev.cases}.isdisjoint(c.expected for c in hidden)
    assert {c.stratum for c in dev.cases} == {c.stratum for c in hidden}

    base = initial_bundle()
    variables = base["variables.yaml"]
    assert isinstance(variables, dict)
    improved: JsonObject = {
        **base,
        "system.md": "{{clean_topic}} — {{resolved_status}}\n{{next_step}}",
        "variables.yaml": {
            **variables,
            "clean_topic": "Clean topic",
            "resolved_status": "Verified state",
        },
    }
    evaluator: CandidateEvaluator = dev
    assert all(case.render(str(improved["system.md"])) == case.expected() for case in CASES)
    node = codec.freeze("baseline", base)
    report = await evaluator.evaluate(node, operation_id="baseline-eval")
    assert (
        report.metrics
        == (
            await PromptDevEvaluator(PromptCandidateCodec(tmp_path)).evaluate(
                node, operation_id="baseline-eval"
            )
        ).metrics
    )
    fixed = await evaluator.evaluate(codec.freeze("fixed", improved), operation_id="fixed-eval")
    assert 0 < report.metrics.objectives[0].value < fixed.metrics.objectives[0].value == 1
    assert report.tier_outcomes[0].bottleneck_profile["misses"]
    assert fixed.tier_outcomes[0].bottleneck_profile["misses"] == {}
    assert sentinel not in report.model_dump_json() + node.model_dump_json() + dev.suite_id


def test_codec_binds_patch_full_payload_and_lineage(tmp_path: Path) -> None:
    host = PromptCandidateCodec(tmp_path)
    codec: EvolutionCandidateCodec = host
    base = initial_bundle()
    parent = host.freeze("root", base)
    target = synthesize(base)
    proposal = MutationProposal(
        parent_candidate_id="root",
        operator_id="edit",
        rationale="Include the action",
        full_payload=target,
        additional_parent_ids=("sibling",),
    )
    child = codec.materialize(parent, proposal, candidate_id="child")
    assert child.parent_ids == ("root", "sibling") and child.generation == 1
    assert codec.payload(parent) == base and codec.payload(child) == target
    patch = codec.ontology.compute_diff(base, target)
    same = codec.materialize(
        parent,
        proposal.model_copy(update={"full_payload": None, "patch": patch}),
        candidate_id="via-diff",
    )
    assert same.draft_ref == child.draft_ref and same.artifact_sha256 == child.artifact_sha256
    with pytest.raises(InvariantVetoedError):
        codec.materialize(child, proposal, candidate_id="wrong-parent")
    with pytest.raises(InvariantVetoedError):
        codec.materialize(
            parent, proposal.model_copy(update={"full_payload": {}}), candidate_id="invalid"
        )
    with pytest.raises(InvariantVetoedError):
        codec.payload(parent.model_copy(update={"draft_ref": "../outside"}))
    host.artifact_path(child).write_bytes(b"changed")
    with pytest.raises(InvariantVetoedError, match="digest mismatch"):
        codec.payload(child)
