import importlib.util
from datetime import UTC, datetime
from types import ModuleType

import pytest
from ancrel_rsi_evolution import BudgetLimits, CandidateNode, MetricVector, ObjectiveAxis
from jsonschema import Draft202012Validator

from test_support import copy_example, schema_validator


@pytest.fixture(scope="session")
def demo(tmp_path_factory: pytest.TempPathFactory) -> ModuleType:
    example = copy_example("be.rsi-evolution", tmp_path_factory.mktemp("demo") / "walkthrough")
    spec = importlib.util.spec_from_file_location("walkthrough", example / "walkthrough.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def limits() -> BudgetLimits:
    return BudgetLimits(
        max_llm_tokens=10,
        max_cost_usd=0.3,
        max_sandbox_cpu_seconds=5,
        max_wall_clock_seconds=5,
        max_generations=2,
        max_evaluations=4,
    )


@pytest.fixture
def node() -> CandidateNode:
    return CandidateNode(
        candidate_id="first",
        parent_ids=(),
        generation=0,
        mutation_operator="seed",
        draft_ref="draft",
        artifact_sha256="1" * 64,
        status="evaluated",
        verdict="passed",
        metrics=MetricVector(
            hard_invariants_passed=True,
            objectives=(
                ObjectiveAxis(name="quality", direction="maximize", value=3),
                ObjectiveAxis(name="time", direction="minimize", value=2),
            ),
        ),
        created_at=datetime(2026, 1, 1, tzinfo=UTC),
    )


@pytest.fixture(scope="session")
def schema() -> Draft202012Validator:
    return schema_validator("rsi-evolution.v1.json")
