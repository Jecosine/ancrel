"""Validate the offline snapshot bundle independently of the TS reader."""

import json
from hashlib import sha256
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

SCHEMAS = Path(__file__).resolve().parents[5] / "schemas"
VECTORS = SCHEMAS / "golden-vectors/research-v1"
NAMES = ("snapshot-ref", "region-snapshot", "check-receipt")
BUNDLE = {name: json.loads((SCHEMAS / f"{name}.v1.json").read_bytes()) for name in NAMES}
REGISTRY = Registry().with_resources(
    (doc["$id"], Resource.from_contents(doc)) for doc in BUNDLE.values()
)


def _unique(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError("Duplicate JSON member")
    return result


def test_duplicate_members_rejected_before_validation() -> None:
    with pytest.raises(ValueError, match="Duplicate JSON member"):
        json.loads('{"target":{"version":"r1","version":"r2"}}', object_pairs_hook=_unique)


@pytest.mark.parametrize("name", NAMES)
def test_snapshot_contract(name: str) -> None:
    doc = BUNDLE[name]
    Draft202012Validator.check_schema(doc)
    check = Draft202012Validator(doc, registry=REGISTRY, format_checker=FormatChecker())
    vectors = json.loads((VECTORS / f"{name}.json").read_bytes())
    assert vectors["schema"] == doc["$id"]
    for kind, record in zip(vectors["recordKinds"], vectors["records"], strict=True):
        assert doc["$ref"] == f"#/$defs/{kind}"
        check.validate(record)
    for case in vectors["extraValid"]:
        check.validate(case["payload"])
    for case in vectors["negative"]:
        assert not check.is_valid(case["payload"]), case["reason"]


def test_original_bytes() -> None:
    raw = (VECTORS / "lines.json").read_bytes()
    snapshot = json.loads(raw, object_pairs_hook=_unique)
    assert snapshot == json.loads((VECTORS / "region-snapshot.json").read_bytes())["records"][0]
    ref = json.loads((VECTORS / "snapshot-ref.json").read_bytes())["records"][0]
    assert sha256(raw).hexdigest() == ref["target"]["content_digest"]
    for asset, edge in zip(snapshot["assets"], ref["inputs"], strict=True):
        data = (VECTORS / (asset["asset_id"] + ".pbm")).read_bytes()
        assert sha256(data).hexdigest() == asset["content_digest"] == edge["pin"]["content_digest"]
