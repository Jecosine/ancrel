"""Run with uv run python -B -m pytest in the Python workspace."""

import json
from hashlib import sha256
from pathlib import Path

from ancrel_rsi_evolution import models as e
from ancrel_rsi_kernel import models as k
from ancrel_task_runtime import models as t
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

SCHEMAS = Path(__file__).resolve().parents[3] / "schemas"
VECTORS = [
    json.loads(path.read_text())
    for path in sorted((SCHEMAS / "golden-vectors/rsi-v1").glob("*.json"))
]


def test_offline_contracts_and_python_round_trip():
    schemas = {p.name: json.loads(p.read_text()) for p in SCHEMAS.glob("*.v1.json")}
    registry = Registry().with_resources(
        (name, Resource.from_contents(schema)) for name, schema in schemas.items()
    )
    types = [
        [], [],
        [k.Scope, k.ArtifactRef, k.OntologyRevision, k.Draft, k.UnifiedDiffPayload, k.DraftChange],
        [t.TaskRecord, t.RunRecord, t.TaskEvent, t.TaskEvent, t.TaskEvent, t.InterventionRecord,
         t.TaskReceipt, t.IdempotencyRecord, t.IdempotencyError],
        [t.TaskEvent] * 3,
        [k.EvaluationSuite] * 3 + [k.EvaluationRun] * 4 + [k.ApprovalPolicyConfig],
        [k.ReleasePreview, k.ApprovalRecord],
        [k.WritebackJournalEntry] * 4 + [k.InternalRollback, k.ExternalRevert],
        [e.BudgetLimits, e.BudgetUsage, e.Experiment, e.CandidateNode, e.ArchiveSnapshot, e.Experiment],
        [e.CascadeEvaluationResult],
        [e.CandidateNode] * 4 + [e.ArchiveSnapshot] * 2,
        [e.BlindTestComparison],
    ]
    for vector, models in zip(VECTORS, types, strict=True):
        schema = schemas[vector["schema"]]
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema, registry=registry, format_checker=FormatChecker())
        for record in vector["records"]:
            validator.validate(record)
        if models:
            for record, model in zip(vector["records"], models, strict=True):
                decoded = model.model_validate_json(json.dumps(record))
                assert json.loads(decoded.model_dump_json(exclude_unset=True)) == record


def test_solver_veto_and_archive_lineage():
    report, = VECTORS[9]["records"]
    first, *skipped = report["tier_outcomes"]
    assert first["verdict"] == report["eval_run"]["verdict"] == "failed"
    assert not report["aggregate_metrics"]["hard_invariants_passed"]
    assert first["counterexamples"][0]["invariant_name"] == report["veto_reason"]
    assert len(skipped) == 2 and all(
        t["short_circuited"] and t["verdict"] == "not_evaluated"
        and t["reason_code"] == "short_circuited_by_tier0_veto" for t in skipped
    )
    *nodes, pareto, grid = VECTORS[10]["records"]
    assert (pareto["archive_kind"], grid["archive_kind"]) == ("pareto", "map_elites")
    assert not pareto["cells"]
    passed = {n["candidate_id"]: n for n in nodes if n["verdict"] == "passed"}
    failed, = [n for n in nodes if n["verdict"] == "failed"]
    assert set(failed["parent_ids"]) <= passed.keys() and failed["failure_summary"]
    assert failed["artifact_sha256"] == report["eval_run"]["candidate_digest"]
    for snapshot in (pareto, grid):
        assert snapshot["total_failed_retained"] == 1
        assert snapshot["total_evaluated"] == len(nodes)
    assert set(pareto["frontier_ids"]) == {"candidate-greedy", "candidate-deep"}
    assert set(grid["frontier_ids"]) == passed.keys()
    assert set(grid["cells"].values()) == passed.keys()
    for cell, elite in grid["cells"].items():
        descriptors = passed[elite]["metrics"]["behavior_descriptors"]
        assert json.loads(cell) == [descriptors["runtime_bucket"], descriptors["search_family"]]


def test_task_and_cli():
    catalog, waiting = VECTORS[0]["records"]
    task, run, *tail = VECTORS[3]["records"]
    *events, intervention, receipt, stored, mismatch = tail
    assert catalog["ok"] and catalog["exitCode"] == 0
    assert waiting["exitCode"] == 1 and waiting["error"]["code"] == "WAITING_INPUT"
    assert waiting["next"]["action"] == "respond_intervention"
    assert waiting["receipt"] == receipt == stored["response_body"]
    assert task["active_run_id"] == run["run_id"] == intervention["run_id"]
    assert run["fence"] == intervention["fence"]
    assert [e["seq"] for e in events] == list(range(1, task["last_event_seq"] + 1))
    assert receipt["state"] == task["status"] == run["status"]
    assert mismatch["request_digest"] != mismatch["stored_digest"]
    assert [e["error"]["code"] for e in VECTORS[1]["records"]] == [
        "IDEMPOTENCY_MISMATCH", "REVISION_CONFLICT"
    ]


def test_preview_binds_draft_evidence_policy_and_writeback():
    scope, artifact, revision, draft, diff, change = VECTORS[2]["records"]
    assert change["patch"] == diff
    assert scope["accepted_revision"] == draft["base_revision"] == revision["revision_id"]
    assert revision["artifact"] == artifact and artifact["complete"]
    *suites, passed, failed, skipped, untrusted, policy = VECTORS[5]["records"]
    for run, verdict in zip([passed, failed, skipped, untrusted],
                            ["passed", "failed", "not_evaluated", "untrusted"], strict=True):
        assert run["verdict"] == verdict
        ids = {case for tier in suites for case in tier["case_ids"]}
        assert run["unique_case_count"] == len(ids) < sum(len(t["case_ids"]) for t in suites)
        assert ids == {result["case_id"] for result in run["outcomes"]}
    preview, approval = VECTORS[6]["records"]
    assert untrusted["eval_run_id"] == preview["eval_run_id"]
    assert preview["base_revision"] == draft["base_revision"]
    assert preview["eval_verdict_digest"] == sha256(
        json.dumps(untrusted, separators=(",", ":"), sort_keys=True).encode()
    ).hexdigest()
    assert preview["diff_digest"] == sha256(diff["diff"].encode()).hexdigest()
    assert preview["requires_unverified_ack"] and policy["allow_unverified_with_ack"]
    assert approval["preview_id"] == preview["preview_id"]
    assert approval["actor"] == approval["unverified_acknowledged_by"]
    assert approval["policy_version"] == policy["policy_version"]
    assert approval["approved_at"] < preview["expires_at"]
    intent, applied, recovered, held, internal, external = VECTORS[7]["records"]
    assert VECTORS[7]["recovery_paths"] == [
        [intent["state"], applied["state"], end["state"]] for end in (recovered, held)
    ]
    for entry in (intent, applied, recovered, held):
        assert entry["approval_id"] == approval["approval_id"]
        assert entry["post_target_digest"] == preview["material_sha256"] == draft["content_sha256"]
        assert entry["pre_target_digest"] == preview["target_pre_sha256"]
    assert recovered["observed_target_digest"] == applied["post_target_digest"]
    assert held["observed_target_digest"] not in (held["pre_target_digest"], held["post_target_digest"])
    assert "target_uri" not in internal and internal["kind"] == "internal_rollback"
    assert external["kind"] == "external_revert" and external["expected_target_digest"] == applied["post_target_digest"]
