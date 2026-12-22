"""Unified command implementation for accepted solver revisions, drafts and experiments."""

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

from ancrel_research_workflow.host import HostServices
from ancrel_rsi_evolution.models import (
    CASCADE_TIER_ORDER,
    CascadeEvaluationResult,
    FrozenHoldoutRequest,
)
from ancrel_rsi_evolution.ports import SealedHoldoutEvaluator
from ancrel_rsi_kernel.drafts import append_revision, head, revision
from ancrel_rsi_kernel.errors import (
    RevisionConflictError,
    UnverifiedReleaseBlockedError,
)
from ancrel_rsi_kernel.evaluation import EvalGate, VersionedApprovalPolicy
from ancrel_rsi_kernel.models import (
    ApprovalPolicyConfig,
    CommandContext,
    Draft,
    EvaluationSuite,
    InternalRollback,
    ReleaseRecord,
)
from ancrel_rsi_kernel.storage import InvalidRequestError, new_id, one
from ancrel_task_runtime.models import JsonObject

from .cascade import SolverEvaluation
from .experiments import SCOPE, WINDOW, Experiments, Options
from .release import PublishedBundles
from .tiers import SCHEDULER, Execution
from .workspace import SolverCodec, variant


def required(body: JsonObject, key: str) -> str:
    value = body.get(key)
    if not isinstance(value, str) or not value.strip():
        raise InvalidRequestError(f"Expected {key}")
    return value


class Host:
    def __init__(
        self,
        root: Path,
        codec: SolverCodec,
        execution: Execution,
        evaluate: Callable[[int, SealedHoldoutEvaluator | None], SolverEvaluation],
    ) -> None:
        self.codec, self.execution, self.evaluate = codec, execution, evaluate
        self.gate = EvalGate(tier_order=CASCADE_TIER_ORDER)
        policy = VersionedApprovalPolicy(
            ApprovalPolicyConfig(
                policy_version="solver-strict-v1",
                min_coverage=1.0,
                max_failed_cases=0,
                allow_unverified_with_ack=False,
            ),
            tier_order=self.gate.tier_order,
        )
        self.services = HostServices.open(
            root=root,
            scope=SCOPE,
            ontology=codec.ontology,
            commit_factory=PublishedBundles,
            approval_policy=policy,
            tier_order=self.gate.tier_order,
            ttl_seconds=600,
            validator=lambda schema, value: None,
            initializer=self._init_solver,
        )
        self.db = self.services.db
        self.artifacts = self.services.artifacts
        self.drafts = self.services.drafts
        self.journal = self.services.journal
        self.previews = self.services.previews
        self.reconciler = self.services.reconciler
        self.commands = self.services.commands
        self.reconciler.reconcile()
        self.experiments: Experiments

    def _init_solver(self, services: HostServices) -> None:
        with services.db.transaction(write=True) as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS solver_records(kind TEXT, id TEXT, body TEXT, "
                "PRIMARY KEY(kind,id))"
            )
            if not db.execute("SELECT 1 FROM scopes WHERE scope=?", (SCOPE,)).fetchone():
                ref = services.artifacts.put(self.codec.ontology.serialize(self.codec.baseline))
                append_revision(db, SCOPE, None, ref)

    def revision(self, key: str) -> JsonObject:
        return self.services.revision_bundle(key)

    def record(self, kind: str, key: str, value: dict[str, Any]) -> None:
        with self.db.transaction(write=True) as db:
            db.execute("INSERT INTO solver_records VALUES (?,?,?)", (kind, key, json.dumps(value)))

    def read(self, kind: str, key: str) -> dict[str, Any]:
        with self.db.transaction() as db:
            data = one(db, "SELECT body FROM solver_records WHERE kind=? AND id=?", kind, key)[
                "body"
            ]
        result: dict[str, Any] = json.loads(data)
        return result

    def bundle(self, draft: Draft) -> JsonObject:
        return self.codec.ontology.deserialize(self.drafts.material(draft.draft_id))

    def show(self, draft: Draft) -> JsonObject:
        return {**draft.model_dump(mode="json"), "bundle": self.bundle(draft)}

    def candidate(self, draft: Draft, body: JsonObject) -> JsonObject:
        if "bundle" in body:
            bundle = body["bundle"]
            if not isinstance(bundle, dict):
                raise InvalidRequestError("Expected source bundle")
            return bundle
        iterations = body.get("iterations", 8)
        if type(iterations) is not int:
            raise InvalidRequestError("Expected integer iterations")
        return {
            **self.bundle(draft),
            SCHEDULER: variant(required(body, "search_family"), iterations),
        }

    async def evaluation(self, draft: Draft, body: JsonObject) -> JsonObject:
        self.execution.ready()
        node = self.codec.freeze(draft.draft_id, self.bundle(draft))
        seed = body.get("seed", 17)
        if type(seed) is not int:
            raise InvalidRequestError("Expected integer seed")
        judge = None
        frozen = None
        tier = body.get("tier", "development")
        if tier == "tier2_sealed_holdout":
            key = required(body, "experiment_id")
            winner = self.experiments.winner(key)
            check = self.experiments.store.load(key)
            assert check
            if winner.artifact_sha256 != node.artifact_sha256 or (
                check.experiment.base_revision != draft.base_revision
            ):
                raise RevisionConflictError("Only the frozen experiment winner can use its quota")
            seed = check.experiment.seed
            judge = self.experiments.judge(key, seed) if self.experiments.judge else None
            incumbent = next(
                n for n in check.nodes if n.candidate_id == check.experiment.incumbent_id
            )
            frozen = FrozenHoldoutRequest(
                candidate_digest=node.artifact_sha256,
                artifact_uri=node.draft_ref,
                incumbent_digest=incumbent.artifact_sha256,
                holdout_window_id=WINDOW,
            )
        elif tier != "development":
            raise InvalidRequestError("Unknown tier selection")
        report = await self.evaluate(seed, judge).report(node, new_id(), frozen)
        receipts = self.experiments.receipts
        if receipts and frozen is None:
            receipts.remember(
                receipts.key(draft.base_revision, node.artifact_sha256, seed),
                SolverEvaluation.development_result(report),
            )
        self.record("evaluation", report.eval_run.eval_run_id, report.model_dump(mode="json"))
        return report.model_dump(mode="json")

    async def handle(self, verb: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        try:
            return await self.command(verb, ctx, body)
        except ValueError as exc:
            raise InvalidRequestError(str(exc)) from exc

    async def command(self, verb: str, ctx: CommandContext, body: JsonObject) -> JsonObject:
        accepted = self.drafts.accepted(SCOPE)
        if ctx.base_revision and ctx.base_revision != accepted.revision_id:
            raise RevisionConflictError("Accepted revision changed")
        if verb == "scope":
            return {"scope_id": SCOPE, "accepted_revision": accepted.revision_id}
        if verb.startswith("experiment."):
            if verb in ("experiment.run", "experiment.compare"):
                self.execution.ready()
                args = {k: v for k, v in body.items() if k != "base_revision"}
                if verb == "experiment.run":
                    return await self.experiments.run(ctx, args, accepted.revision_id)
                return await self.experiments.compare(
                    accepted.revision_id, Options.model_validate(args)
                )
            key = required(body, "experiment_id")
            if verb == "experiment.diff":
                check = self.experiments.store.load(key)
                if check is None:
                    raise InvalidRequestError("Unknown experiment")
                nodes = {node.candidate_id: node for node in check.nodes}
                selected = nodes.get(required(body, "candidate_id"))
                if selected is None:
                    raise InvalidRequestError("Candidate is outside this experiment")
                parent = nodes[selected.parent_ids[0]] if selected.parent_ids else selected
                return self.codec.inspect(
                    self.codec.payload(parent), self.codec.payload(selected)
                ).model_dump(mode="json")
            if verb == "experiment.status":
                return self.experiments.status(key)
            view = body.get("view", "all")
            if view not in ("all", "grid", "pareto"):
                raise InvalidRequestError("Unknown archive view")
            return self.experiments.inspect(key, str(view))
        if verb == "draft.open":
            bundle = None
            if "experiment_id" in body:
                key = required(body, "experiment_id")
                winner = self.experiments.winner(key)
                check = self.experiments.store.load(key)
                if not check or check.experiment.base_revision != accepted.revision_id:
                    raise RevisionConflictError("Experiment baseline changed")
                bundle = self.codec.payload(winner)
            draft = self.drafts.open(SCOPE, accepted.revision_id)
            if bundle is not None:
                draft, _ = self.drafts.update(
                    draft.draft_id,
                    bundle,
                    base_revision=draft.base_revision,
                    expected_draft_revision=1,
                )
            return self.show(draft)
        if verb == "release.publish":
            return self.publish(ctx, body)
        if verb == "release.revert":
            return self.revert(ctx, body)
        draft = self.drafts.get(required(body, "draft_id"))
        if verb == "draft.show":
            return self.show(draft)
        if verb == "draft.patch":
            expected = body.get("expected_draft_revision")
            if type(expected) is not int:
                raise InvalidRequestError("Expected integer draft revision")
            candidate = self.candidate(draft, body)
            self.codec.inspect(self.bundle(draft), candidate)
            self.codec.sources(candidate)
            updated, _ = self.drafts.update(
                draft.draft_id,
                candidate,
                base_revision=required(body, "base_revision"),
                expected_draft_revision=expected,
            )
            return self.show(updated)
        if verb == "eval.run":
            return await self.evaluation(draft, body)
        diff = self.codec.inspect(self.revision(draft.base_revision), self.bundle(draft))
        if verb == "draft.diff":
            return diff.model_dump(mode="json")
        if verb != "release.preview":
            raise InvalidRequestError("Unknown command")
        evaluation = required(body, "eval_run_id")
        report = CascadeEvaluationResult.model_validate_json(
            json.dumps(self.read("evaluation", evaluation))
        )
        if (
            draft.content_sha256 != report.eval_run.candidate_digest
            or draft.base_revision != accepted.revision_id
        ):
            raise RevisionConflictError("Evaluation or base differs from draft")
        run = report.eval_run
        suites = [
            EvaluationSuite(suite_id=t.tier, tier=t.tier, case_ids=t.case_ids) for t in run.tiers
        ]
        gate_run = self.gate.summarize(
            self.gate.freeze_inputs(suites, draft.content_sha256),
            run.outcomes,
            eval_run_id=evaluation,
        )
        pinned = self.previews.create(
            scope_id=SCOPE,
            base_revision=draft.base_revision,
            material=self.drafts.material(draft.draft_id),
            evaluation=gate_run,
            diff=diff,
            target_uri="solver-bundle/" + draft.content_sha256,
        )
        preview: JsonObject = {
            **pinned.model_dump(mode="json"),
            "draft_id": draft.draft_id,
            "draft_revision": draft.draft_revision,
            "sha256": draft.content_sha256,
            "patch": diff.model_dump(mode="json"),
            "expires_at": pinned.expires_at.timestamp(),
        }
        self.record("preview", str(preview["preview_id"]), preview)
        return preview

    def publish(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        reason = required(body, "reason")
        key = required(body, "preview_id")
        preview = self.read("preview", key)
        report = CascadeEvaluationResult.model_validate_json(
            json.dumps(self.read("evaluation", preview["eval_run_id"]))
        )
        final = report.tier_outcomes[-1].sealed_summary
        if (
            self.execution.local
            or report.eval_run.trust_level != "verified"
            or (
                report.eval_run.verdict != "passed"
                or not report.aggregate_metrics.hard_invariants_passed
                or final is None
                or final.candidate_digest != preview["sha256"]
                or final.sample_count < 2
                or final.holdout_window_id != WINDOW
                or final.verdict != "passed"
                or any(
                    t.verdict != "passed" or t.trust_level != "verified"
                    for t in report.tier_outcomes
                )
            )
        ):
            raise UnverifiedReleaseBlockedError("Publication requires three verified passing tiers")
        with self.db.transaction() as db:
            row = one(db, "SELECT record,material FROM drafts WHERE id=?", preview["draft_id"])
            draft = Draft.model_validate_json(row["record"])
            if (
                draft.content_sha256 != preview["sha256"]
                or draft.draft_revision != preview["draft_revision"]
            ):
                raise RevisionConflictError("Draft changed after preview")
            material = bytes(row["material"])
        result = self.previews.submit(
            key,
            material=material,
            ctx=ctx.model_copy(update={"base_revision": draft.base_revision}),
            reason=reason,
        )
        return {
            **result.model_dump(mode="json"),
            "parent_revision": draft.base_revision,
            "actor": ctx.actor,
            "reason": reason,
            "preview_id": key,
        }

    def revert(self, ctx: CommandContext, body: JsonObject) -> JsonObject:
        reason = required(body, "reason")
        release_id = required(body, "release_id")
        with self.db.transaction() as db:
            row = db.execute(
                "SELECT receipt FROM journals WHERE json_extract(receipt,'$.release_id')=?",
                (release_id,),
            ).fetchone()
        if row:
            released = ReleaseRecord.model_validate_json(row["receipt"])
            update = self.journal.rollback_internal(
                InternalRollback(
                    kind="internal_rollback",
                    release_id=release_id,
                    actor=ctx.actor,
                    base_revision=released.revision_id,
                ),
                ctx,
            )
            return {
                "revision_id": update.revision_id,
                "actor": ctx.actor,
                "release_id": release_id,
                "reason": reason,
            }
        # Releases created by the original internal-only host still have their revision record.
        release = self.read("release", release_id)
        with self.db.transaction(write=True) as db:
            current = head(db, SCOPE)
            if current != release["revision_id"]:
                raise RevisionConflictError("Supplied release is no longer active")
            old = revision(db, release["parent_revision"])
            updated = append_revision(db, SCOPE, current, old.artifact)
            result: JsonObject = {
                "revision_id": updated.revision_id,
                "actor": ctx.actor,
                "release_id": release["release_id"],
                "reason": reason,
            }
            db.execute(
                "INSERT INTO solver_records VALUES ('revert',?,?)",
                (updated.revision_id, json.dumps(result)),
            )
        return result
