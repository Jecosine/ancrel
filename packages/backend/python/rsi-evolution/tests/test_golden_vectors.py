import json
from pathlib import Path

import pytest
from ancrel_rsi_evolution import (
    ArchiveSnapshot,
    BlindTestComparison,
    BudgetLimits,
    BudgetUsage,
    CandidateNode,
    Experiment,
)
from jsonschema import Draft202012Validator

pytest_plugins = ("evolution_fixtures",)

VECTORS = Path(__file__).resolve().parents[5] / "schemas/golden-vectors/rsi-v1"


@pytest.mark.parametrize(
    ("prefix", "models"),
    [
        ("09", (BudgetLimits, BudgetUsage, Experiment, CandidateNode, ArchiveSnapshot, Experiment)),
        ("12", (BlindTestComparison,)),
    ],
)
def test_frozen_vectors(
    prefix: str, models: tuple[type, ...], schema: Draft202012Validator
) -> None:
    records = json.loads(next(VECTORS.glob(prefix + "-*.json")).read_text())["records"]
    for raw, model in zip(records, models, strict=True):
        obj = model.model_validate_json(json.dumps(raw))
        schema.validate(obj.model_dump(mode="json"))
        assert obj.model_dump(mode="json", exclude_unset=True) == raw
        assert model.model_validate_json(obj.model_dump_json()) == obj
