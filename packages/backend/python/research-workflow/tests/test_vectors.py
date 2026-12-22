"""Wire parity tests: all 4 schemas, 21 record types, golden vectors, and negative cases."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from ancrel_research_workflow.models import (
    RECORD_MODELS,
    canonical_json,
    digest_value,
    parse_strict_json,
    validate_record_json,
)
from jsonschema import Draft202012Validator, FormatChecker

REPO_ROOT = Path(__file__).resolve().parents[5]
SCHEMAS_DIR = REPO_ROOT / "schemas"
VECTORS_DIR = SCHEMAS_DIR / "golden-vectors" / "research-v1"
RESEARCH_SCHEMAS = ("exploration", "composition-lock", "ref-bundle", "memory-rule")


def _load_validator(name: str) -> Draft202012Validator:
    schema = json.loads((SCHEMAS_DIR / f"{name}.v1.json").read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=FormatChecker())


def test_all_four_schemas_and_21_record_types_roundtrip() -> None:
    assert len(RECORD_MODELS) == 21
    seen_kinds: set[str] = set()
    for name in RESEARCH_SCHEMAS:
        validator = _load_validator(name)
        data = json.loads((VECTORS_DIR / f"{name}.json").read_text(encoding="utf-8"))
        for kind, rec in zip(data["recordKinds"], data["records"], strict=True):
            validator.validate(rec)
            raw = json.dumps(rec, ensure_ascii=False)
            model = validate_record_json(raw)
            assert model.model_dump(mode="json", exclude_unset=True) == rec
            assert type(model) is RECORD_MODELS[kind]
            seen_kinds.add(kind)
        for extra in data["extraValid"]:
            validator.validate(extra["payload"])
            model = validate_record_json(json.dumps(extra["payload"], ensure_ascii=False))
            assert model.model_dump(mode="json", exclude_unset=True) == extra["payload"]
    assert seen_kinds == set(RECORD_MODELS.keys())


@pytest.mark.parametrize("schema_name", RESEARCH_SCHEMAS)
def test_negative_vectors_rejected_by_schema_and_pydantic(schema_name: str) -> None:
    validator = _load_validator(schema_name)
    data = json.loads((VECTORS_DIR / f"{schema_name}.json").read_text(encoding="utf-8"))
    assert len(data["negative"]) > 0
    for item in data["negative"]:
        payload = item["payload"]
        assert not validator.is_valid(payload), (
            f"Schema accepted {item['reason']} for {item['recordKind']}"
        )
        with pytest.raises((ValueError, Exception)):
            validate_record_json(json.dumps(payload, ensure_ascii=False))


def test_strict_json_rejects_duplicate_keys_floats_and_constants() -> None:
    with pytest.raises(ValueError, match="Duplicate JSON key"):
        parse_strict_json('{"a": 1, "a": 2}')
    with pytest.raises(ValueError, match="Floating-point"):
        parse_strict_json('{"calls": 1.5}')
    with pytest.raises(ValueError, match="Invalid JSON constant"):
        parse_strict_json('{"x": NaN}')


def test_canonical_digest_preserves_unicode_without_ascii_escaping() -> None:
    data = json.loads((VECTORS_DIR / "ref-bundle.json").read_text(encoding="utf-8"))
    for vec in data["digestVectors"]:
        assert canonical_json(vec["value"]) == f'"{vec["value"]}"'
        assert digest_value(vec["value"]) == vec["sha256"]


def test_all_18_a4_conformance_fixtures_present() -> None:
    conf_dir = VECTORS_DIR / "conformance"
    counts = {
        "budget-and-pause.json": 6,
        "eval-and-claims.json": 8,
        "ref-bundle-and-memory.json": 4,
    }
    ids: set[str] = set()
    for file, expected in counts.items():
        data = json.loads((conf_dir / file).read_text(encoding="utf-8"))
        assert data["schema_version"] == "ancrel.fixtures.v1"
        assert len(data["fixtures"]) == expected
        for fix in data["fixtures"]:
            assert fix["id"] not in ids
            ids.add(fix["id"])
    assert len(ids) == 18
