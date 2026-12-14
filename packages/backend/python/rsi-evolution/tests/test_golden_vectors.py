import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution import (
    ArchiveSnapshot,
    BlindTestComparison,
    BudgetLimits,
    BudgetUsage,
    CandidateNode,
    CascadeEvaluationResult,
    Experiment,
)

from test_support import schema_validator
from test_support.vectors import DIRECTORY, VECTORS, bind_records, index_vectors, records, vector

MODELS = {
    "BudgetLimits": BudgetLimits,
    "BudgetUsage": BudgetUsage,
    "Experiment": Experiment,
    "CandidateNode": CandidateNode,
    "ArchiveSnapshot": ArchiveSnapshot,
    "CascadeEvaluationReport": CascadeEvaluationResult,
    "BlindTestComparison": BlindTestComparison,
}


@pytest.mark.parametrize("key", ["09", "10", "11", "12"])
def test_frozen_vectors(key: str) -> None:
    schema = schema_validator(VECTORS[key].schema)
    for name, raw in records(key).items():
        model = MODELS[name.partition(".")[0]]
        obj = model.model_validate_json(json.dumps(raw))
        schema.validate(obj.model_dump(mode="json"))
        assert obj.model_dump(mode="json", exclude_unset=True) == raw
        assert model.model_validate_json(obj.model_dump_json()) == obj


def test_file_and_record_order_do_not_select_models() -> None:
    paths = list(DIRECTORY.glob("*.json"))
    assert index_vectors(paths) == index_vectors(reversed(paths))
    for key, spec in VECTORS.items():
        envelope = vector(key)
        envelope["records"].reverse()
        assert bind_records(spec, envelope) == records(key)


def test_duplicate_vector_id() -> None:
    with pytest.raises(ValueError, match="duplicate vector ID 09"):
        index_vectors([*DIRECTORY.glob("*.json"), Path("09-shadow.json")])


def test_missing_expected_file() -> None:
    with pytest.raises(ValueError, match="missing vector 12-"):
        index_vectors(p for p in DIRECTORY.glob("*.json") if p.name != VECTORS["12"].file)


@pytest.mark.parametrize("uri", ["https://invalid.example/unknown", "rsi-task.v1.json"])
@pytest.mark.parametrize("location", ["schema", "$schema", "record"])
def test_reject_unknown_or_mismatched_schema(uri: str, location: str) -> None:
    envelope = vector("09")
    if location == "record":
        envelope["records"][-1]["$schema"] = uri
    else:
        envelope[location] = uri
    with pytest.raises(ValueError, match="schema"):
        bind_records(VECTORS["09"], envelope)


def test_duplicate_record_cannot_replace_missing_kind() -> None:
    envelope = vector("09")
    envelope["records"][-1] = envelope["records"][0]
    with pytest.raises(ValueError, match="duplicate or unexpected record BudgetLimits"):
        bind_records(VECTORS["09"], envelope)
