"""Frozen prompt artifacts and exact-match evaluation on the synthetic development suite."""

from collections import Counter
from importlib.resources import files
from pathlib import Path
from time import monotonic_ns

from ancrel_rsi_evolution.errors import InvariantVetoedError
from ancrel_rsi_evolution.models import (
    CandidateEvaluation,
    CandidateNode,
    CascadeTierOutcome,
    MetricVector,
    MutationProposal,
    ObjectiveAxis,
)
from ancrel_rsi_evolution.ports import CandidateEvaluator, EvolutionCandidateCodec
from ancrel_rsi_kernel.artifacts import atomic_write
from ancrel_rsi_kernel.storage import now
from ancrel_task_runtime.models import JsonObject, WireModel

from .ontology import PromptOntologyAdapter, digest, render_summary


class PromptCandidateCodec(EvolutionCandidateCodec):
    ontology = PromptOntologyAdapter()

    def __init__(self, artifact_dir: Path) -> None:
        self.root = artifact_dir.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def artifact_path(self, node: CandidateNode) -> Path:
        if node.draft_ref != node.artifact_sha256:
            raise InvariantVetoedError("Unexpected frozen prompt reference")
        return self.root / node.artifact_sha256

    def payload(self, node: CandidateNode) -> JsonObject:
        data = self.artifact_path(node).read_bytes()
        if digest(data) != node.artifact_sha256:
            raise InvariantVetoedError("Frozen prompt digest mismatch")
        return self.ontology.deserialize(data)

    def freeze(
        self,
        candidate_id: str,
        bundle: JsonObject,
        *,
        parents: tuple[str, ...] = (),
        generation: int = 0,
        operator: str = "incumbent",
    ) -> CandidateNode:
        if issues := self.ontology.validate(bundle):
            raise InvariantVetoedError(", ".join(issues))
        data = self.ontology.serialize(bundle)
        sha = digest(data)
        atomic_write(self.root / sha, data)
        return CandidateNode(
            candidate_id=candidate_id,
            parent_ids=parents,
            generation=generation,
            mutation_operator=operator,
            draft_ref=sha,
            artifact_sha256=sha,
            status="proposed",
            verdict="not_evaluated",
            created_at=now(),
        )

    def materialize(
        self, parent: CandidateNode, proposal: MutationProposal, *, candidate_id: str
    ) -> CandidateNode:
        if parent.candidate_id != proposal.parent_candidate_id:
            raise InvariantVetoedError("Proposal parent mismatch")
        base = self.payload(parent)
        bundle = proposal.full_payload
        if proposal.patch is not None:
            try:
                bundle = self.ontology.apply_patch(base, proposal.patch)
            except ValueError as exc:
                raise InvariantVetoedError(str(exc)) from exc
        assert bundle is not None  # MutationProposal validates the exclusive material choice.
        return self.freeze(
            candidate_id,
            bundle,
            generation=parent.generation + 1,
            parents=(parent.candidate_id, *proposal.additional_parent_ids),
            operator=proposal.operator_id,
        )


class SummaryCase(WireModel):
    case_id: str
    stratum: str
    fields: dict[str, str]
    expected: str

    def score(self, template: str) -> int:
        return int(render_summary(template, self.fields) == self.expected)


class PromptDevEvaluator(CandidateEvaluator):
    def __init__(self, codec: EvolutionCandidateCodec) -> None:
        self.codec = codec
        data = files("ancrel_rsi_studio_template").joinpath("dev_corpus/cases.jsonl").read_bytes()
        self.cases = tuple(SummaryCase.model_validate_json(line) for line in data.splitlines())
        self.suite_id = "prompt-dev-" + digest(data)

    async def evaluate(self, candidate: CandidateNode, *, operation_id: str) -> CandidateEvaluation:
        start = monotonic_ns()
        template = str(self.codec.payload(candidate)["system.md"])
        misses = [case for case in self.cases if not case.score(template)]
        strata: JsonObject = dict(Counter(case.stratum for case in misses))
        accuracy = (len(self.cases) - len(misses)) / len(self.cases)
        axis = ObjectiveAxis(name="accuracy", direction="maximize", value=accuracy, unit="fraction")
        metrics = MetricVector(hard_invariants_passed=True, objectives=(axis,))
        feedback = f"Dev exact-match misses by stratum: {strata}."
        if misses:
            first = misses[0]
            observed = render_summary(template, first.fields)
            feedback += (
                f" {first.case_id}: expected {first.expected[:160]!r}, got {observed[:160]!r}."
            )
        # A valid, completed benchmark can enter the archive with imperfect accuracy.
        tier = CascadeTierOutcome(
            tier="tier1_dev_benchmark",
            verdict="passed",
            trust_level="verified",
            duration_ms=(monotonic_ns() - start) // 1_000_000,
            metrics=metrics,
            bottleneck_profile={"misses": strata},
        )
        return CandidateEvaluation(
            eval_run_id=operation_id,
            verdict="passed",
            tier_outcomes=(tier,),
            metrics=metrics,
            feedback=feedback,
        )
