"""Trusted package inputs used to construct the solver's scoped ontology."""

from pathlib import Path

from ancrel_rsi_evolution.models import ScopedCodePolicy
from ancrel_rsi_evolution.ports import ScopedCodeOntologyAdapterPort
from ancrel_rsi_kernel.errors import ImmutablePathViolationError
from ancrel_rsi_kernel.storage import digest

DEV_SHA = "7bed188e2a7c8a35b6abf1ca75c194a04d55d0edc81a79339d061d2802a6cc0a"
VERIFIER_SHA = "881e51dcf645a071467dadfc6d7801ef59f207011f6216bc96cb7a7ccd70d87d"
PINNED = {
    "benchmarks/dev/cases.jsonl": DEV_SHA,
    "solver/verifier/feasibility.py": VERIFIER_SHA,
}


def check_inputs(root: Path) -> None:
    for name, expected in PINNED.items():
        path = root / name
        if path.resolve() != path or not path.is_file() or digest(path.read_bytes()) != expected:
            raise ImmutablePathViolationError(
                "Trusted solver input changed", details={"path": name}
            )


def scoped_ontology(
    adapter: type[ScopedCodeOntologyAdapterPort], root: Path
) -> ScopedCodeOntologyAdapterPort:
    check_inputs(root)
    immutable = tuple(PINNED)
    policy = ScopedCodePolicy(
        mutable_globs=("solver/heuristics/*.py", "solver/heuristics/parameters.json"),
        immutable_globs=immutable,
        immutable_manifest_sha256=adapter.immutable_manifest(root, immutable),
    )
    return adapter.from_workspace(root, policy=policy)
