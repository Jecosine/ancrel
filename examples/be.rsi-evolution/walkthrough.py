"""Search keyword rules on development messages and adjudicate four frozen winners."""

import asyncio
import json
import random
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_rsi_evolution import (
    BudgetLimits,
    CandidateEvaluation,
    CandidateNode,
    EvolutionConfig,
    MetricVector,
    ModelRequest,
    MutationProposal,
    ObjectiveAxis,
)
from ancrel_rsi_evolution.budget import usage
from ancrel_rsi_evolution.harness import FairBudgetBenchmarkHarness
from ancrel_rsi_evolution.holdout import SealedFileHoldoutEvaluator
from ancrel_rsi_evolution.loop import EvolutionLoop, SQLiteExperimentStore
from ancrel_rsi_evolution.mutators import ReflectiveDiffMutator
from ancrel_rsi_evolution.providers import OfflineStubProvider
from ancrel_rsi_studio_template.adapters.ontology import PromptOntologyAdapter
from ancrel_task_runtime.models import JsonObject

RULES = ("retry", "retry timeout", "retry timeout busy", "timeout busy")
DEV = (("retry request", True), ("timeout now", True), ("busy queue", True), ("all clear", False))


def bundle(rule: str) -> JsonObject:
    return {
        "system.md": rule,
        "variables.yaml": {"text": "message"},
        "rubric.yaml": {"match": "Flag any matching word."},
    }


def correct(rule: str, message: str, expected: bool) -> bool:
    return bool(set(rule.split()).intersection(message.split())) == expected


def script(request: ModelRequest, rng: random.Random) -> JsonObject:
    parent_rule = json.loads(request.messages[-1].content)["examples"][0]["payload"]["system.md"]
    choices = [rule for rule in RULES if rule != parent_rule]
    return {"rationale": "Try another keyword set", "full_payload": bundle(rng.choice(choices))}


class Drafts:
    ontology = PromptOntologyAdapter()

    def __init__(self, directory: Path) -> None:
        self.directory = directory

    def freeze(self, payload: JsonObject) -> tuple[str, str]:
        if errors := self.ontology.validate(payload):
            raise ValueError(errors)
        digest = self.ontology.compute_digest(payload)
        path = self.directory / digest
        path.write_bytes(self.ontology.serialize(payload))
        return str(path), digest

    def payload(self, node: CandidateNode) -> JsonObject:
        value = self.ontology.deserialize(Path(node.draft_ref).read_bytes())
        if self.ontology.compute_digest(value) != node.artifact_sha256:
            raise ValueError("Frozen draft digest mismatch")
        return value

    def materialize(
        self, parent: CandidateNode, proposal: MutationProposal, *, candidate_id: str
    ) -> CandidateNode:
        value = proposal.full_payload
        if value is None:
            assert proposal.patch is not None
            value = self.ontology.apply_patch(self.payload(parent), proposal.patch)
        path, digest = self.freeze(value)
        return CandidateNode(
            candidate_id=candidate_id,
            parent_ids=(parent.candidate_id, *proposal.additional_parent_ids),
            generation=parent.generation + 1,
            mutation_operator=proposal.operator_id,
            draft_ref=path,
            artifact_sha256=digest,
            status="proposed",
            verdict="not_evaluated",
            created_at=datetime.now(UTC),
        )


class DevelopmentSuite:
    def __init__(self, codec: Drafts) -> None:
        self.codec = codec

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        rule = str(self.codec.payload(candidate)["system.md"])
        score = sum(correct(rule, text, expected) for text, expected in DEV) / len(DEV)
        metrics = MetricVector(
            hard_invariants_passed=True,
            objectives=(ObjectiveAxis(name="accuracy", direction="maximize", value=score),),
        )
        return CandidateEvaluation(
            eval_run_id=operation_id,
            verdict="passed",
            tier_outcomes=(),
            metrics=metrics,
            feedback="Check missed development words.",
        )


async def build_loop(directory: Path, seed: int = 42) -> EvolutionLoop:
    codec = Drafts(directory)
    path, digest = codec.freeze(bundle(RULES[0]))
    incumbent = CandidateNode(
        candidate_id="accepted",
        parent_ids=(),
        generation=0,
        mutation_operator="initial",
        draft_ref=path,
        artifact_sha256=digest,
        status="proposed",
        verdict="not_evaluated",
        created_at=datetime.now(UTC),
    )
    evaluator = DevelopmentSuite(codec)
    initial = await evaluator.evaluate(incumbent, operation_id="accepted-dev")
    incumbent = incumbent.model_copy(
        update={
            "metrics": initial.metrics,
            "verdict": "passed",
            "status": "evaluated",
            "eval_run_id": initial.eval_run_id,
        }
    )
    limits = BudgetLimits(
        max_llm_tokens=10000,
        max_cost_usd=0.1,
        max_sandbox_cpu_seconds=5,
        max_wall_clock_seconds=30,
        max_generations=3,
        max_evaluations=3,
    )
    config = EvolutionConfig(
        experiment_id="keywords",
        scope_id="triage",
        task_id="search",
        base_revision=digest,
        incumbent_id=incumbent.candidate_id,
        seed=seed,
        budget_limits=limits,
        max_holdout_queries_per_experiment=4,
    )
    return EvolutionLoop(
        config=config,
        incumbent=incumbent,
        codec=codec,
        evaluator=evaluator,
        mutator=ReflectiveDiffMutator(OfflineStubProvider(seed, script=script)),
        store=SQLiteExperimentStore(directory / "search.sqlite"),
        mutation_budget=usage(tokens=2400, cost=0.005, wall=3, generations=1),
        evaluation_budget=usage(cpu=1, wall=2, evaluations=1),
    )


def prepare_sealed(directory: Path) -> Path:
    sealed = directory / "sealed"
    sealed.mkdir()
    # Synthetic fixture preparation stands in for a trusted data custodian.
    rows = [
        ("busy worker", True),
        ("please retry", True),
        ("timeout expired", True),
        ("complete", False),
        ("idle worker", False),
        ("retry later", True),
    ]
    manifest = sealed / "window.json"
    manifest.write_text(json.dumps({"window_id": "messages-v1"}))
    cases = sealed / "cases.jsonl"
    with cases.open("w") as stream:
        for text, expected in rows:
            scores = {
                Drafts.ontology.compute_digest(bundle(rule)): int(correct(rule, text, expected))
                for rule in RULES
            }
            print(json.dumps({"scores": scores}), file=stream)
    for path in (manifest, cases):
        path.chmod(0o400)
    sealed.chmod(0o500)
    return sealed


async def main() -> None:
    with TemporaryDirectory() as temp:
        root = Path(temp)
        sealed = prepare_sealed(root)
        loop = await build_loop(root)
        result = await loop.run()
        print(result.status, result.best_candidate_id)
        holdout = SealedFileHoldoutEvaluator(
            sealed,
            max_queries=4,
            quota_path=root / "quota.sqlite",
            experiment_id="comparison",
            objective="accuracy",
            seed=42,
        )
        comparison = await FairBudgetBenchmarkHarness(
            loop, holdout, objective="accuracy"
        ).run_blind_test(
            comparison_id="triage-demo",
            dev_suite_id="dev-messages",
            holdout_window_id="messages-v1",
        )
        print(comparison.model_dump_json(indent=2))


if __name__ == "__main__":
    asyncio.run(main())
