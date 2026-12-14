"""Bind RSI v1 vectors by ID and records by schema kind plus semantic discriminator."""

import json
from collections.abc import Iterable
from copy import deepcopy
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

from . import SCHEMAS, schema_validator

DIRECTORY = SCHEMAS / "golden-vectors/rsi-v1"


@dataclass(frozen=True)
class Vector:
    file: str
    schema: str
    records: tuple[str, ...]


VECTORS = {
    "01": Vector(
        "01-cli-success-and-waiting.json",
        "cli-envelope.v1.json",
        ("Envelope.success", "Envelope.WAITING_INPUT"),
    ),
    "02": Vector(
        "02-cli-conflict-and-idempotency.json",
        "cli-envelope.v1.json",
        ("Envelope.IDEMPOTENCY_MISMATCH", "Envelope.REVISION_CONFLICT"),
    ),
    "03": Vector(
        "03-ontology-draft-diff.json",
        "rsi-ontology.v1.json",
        ("Scope", "ArtifactRef", "OntologyRevision", "Draft", "UnifiedDiffPayload", "DraftChange"),
    ),
    "04": Vector(
        "04-task-lifecycle-events.json",
        "rsi-task.v1.json",
        (
            "Task",
            "Run",
            "TaskEvent.1",
            "TaskEvent.2",
            "TaskEvent.3",
            "Intervention",
            "Receipt",
            "IdempotencyReceipt",
            "IdempotencyError",
        ),
    ),
    "05": Vector(
        "05-sse-cursor-resume.json",
        "rsi-task.v1.json",
        ("TaskEvent.1", "TaskEvent.2", "TaskEvent.3"),
    ),
    "06": Vector(
        "06-eval-four-states.json",
        "rsi-eval.v1.json",
        (
            "EvaluationSuite.suite-1",
            "EvaluationSuite.suite-2",
            "EvaluationSuite.suite-3",
            "EvaluationRun.passed",
            "EvaluationRun.failed",
            "EvaluationRun.not_evaluated",
            "EvaluationRun.untrusted",
            "ApprovalPolicy",
        ),
    ),
    "07": Vector(
        "07-release-preview-approval.json",
        "rsi-release.v1.json",
        ("ReleasePreview", "ApprovalRecord"),
    ),
    "08": Vector(
        "08-writeback-journal-reconcile.json",
        "rsi-release.v1.json",
        (
            "WritebackJournalEntry.INTENT",
            "WritebackJournalEntry.APPLIED",
            "WritebackJournalEntry.RECONCILED",
            "WritebackJournalEntry.CONFLICT_HELD",
            "RollbackRequest.internal_rollback",
            "RollbackRequest.external_revert",
        ),
    ),
    "09": Vector(
        "09-evolution-experiment-and-budget.json",
        "rsi-evolution.v1.json",
        (
            "BudgetLimits",
            "BudgetUsage",
            "Experiment.queued",
            "CandidateNode.candidate-revise",
            "ArchiveSnapshot.pareto",
            "Experiment.budget_exhausted",
        ),
    ),
    "10": Vector(
        "10-cascade-tier0-veto-and-metrics.json",
        "rsi-evolution.v1.json",
        ("CascadeEvaluationReport",),
    ),
    "11": Vector(
        "11-archive-pareto-and-map-elites.json",
        "rsi-evolution.v1.json",
        (
            "CandidateNode.candidate-greedy",
            "CandidateNode.candidate-deep",
            "CandidateNode.candidate-balanced",
            "CandidateNode.candidate-overloaded",
            "ArchiveSnapshot.pareto",
            "ArchiveSnapshot.map_elites",
        ),
    ),
    "12": Vector(
        "12-fair-budget-blind-comparison.json", "rsi-evolution.v1.json", ("BlindTestComparison",)
    ),
}

DISCRIMINATORS = {
    "TaskEvent": "seq",
    "EvaluationSuite": "suite_id",
    "EvaluationRun": "verdict",
    "WritebackJournalEntry": "state",
    "RollbackRequest": "kind",
    "Experiment": "status",
    "CandidateNode": "candidate_id",
    "ArchiveSnapshot": "archive_kind",
}


def index_vectors(paths: Iterable[Path]) -> dict[str, Path]:
    index = {}
    for path in paths:
        key = path.name.partition("-")[0]
        if key in index:
            raise ValueError(f"duplicate vector ID {key}")
        index[key] = path
    for key, spec in VECTORS.items():
        if key not in index or index[key].name != spec.file:
            raise ValueError(f"missing vector {spec.file}")
    if extra := index.keys() - VECTORS.keys():
        raise ValueError(f"unknown vector IDs {sorted(extra)}")
    return index


def bind_records(spec: Vector, envelope: dict[str, Any]) -> dict[str, dict[str, Any]]:
    # v1 declares 'schema' on the envelope. Never let the input select the validator.
    if (
        envelope.get("schema", envelope.get("$schema")) != spec.schema
        or envelope.get("$schema", spec.schema) != spec.schema
    ):
        raise ValueError(f"{spec.file}: expected schema {spec.schema}")
    root = schema_validator(spec.schema)
    kinds = {name.partition(".")[0] for name in spec.records}
    validators = {
        kind: root if kind == "Envelope" else schema_validator(f"{spec.schema}#/$defs/{kind}")
        for kind in kinds
    }
    records = {}
    for raw in envelope["records"]:
        if raw.get("$schema", spec.schema) != spec.schema:
            raise ValueError(f"{spec.file}: mismatched $schema")
        root.validate(raw)
        matches = [name for name, check in validators.items() if check.is_valid(raw)]
        if len(matches) != 1:
            raise ValueError(f"{spec.file}: expected one record kind, got {sorted(matches)}")
        (kind,) = matches
        key = kind
        if kind == "Envelope":
            key += "." + ("success" if raw["ok"] else raw["error"]["code"])
        elif kind in DISCRIMINATORS:
            key += "." + str(raw[DISCRIMINATORS[kind]])
        if key in records or key not in spec.records:
            raise ValueError(f"{spec.file}: duplicate or unexpected record {key}")
        records[key] = raw
    if missing := set(spec.records) - records.keys():
        raise ValueError(f"{spec.file}: missing records {sorted(missing)}")
    return records


@cache
def _load(key: str) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    paths = index_vectors(DIRECTORY.glob("*.json"))
    envelope = json.loads(paths[key].read_bytes())
    return envelope, bind_records(VECTORS[key], envelope)


def records(key: str) -> dict[str, dict[str, Any]]:
    return deepcopy(_load(key)[1])


def vector(key: str) -> dict[str, Any]:
    return deepcopy(_load(key)[0])
