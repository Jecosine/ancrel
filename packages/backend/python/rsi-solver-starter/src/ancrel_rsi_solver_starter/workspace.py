"""Freeze candidate bytes by digest and keep runtime mounts below a host-owned root."""

import difflib
import json
import os
import re
from collections.abc import Mapping
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_rsi_evolution.models import CandidateNode, MutationProposal
from ancrel_rsi_evolution.ports import ScopedCodeOntologyAdapterPort
from ancrel_rsi_kernel.artifacts import atomic_write
from ancrel_rsi_kernel.errors import ImmutablePathViolationError
from ancrel_rsi_kernel.models import UnifiedDiffPayload
from ancrel_rsi_kernel.ports.ontology import OntologyAdapter
from ancrel_rsi_kernel.storage import canonical, digest, now
from ancrel_task_runtime.models import JsonObject
from pydantic import TypeAdapter

from .tiers import FAMILIES, PACKAGE, PARAMETERS, SCHEDULER, WORKSPACE

TEMPLATE = (WORKSPACE / SCHEDULER).read_text()


def variant(family: str, iterations: int) -> str:
    if family not in FAMILIES or type(iterations) is not int or not 1 <= iterations <= 32:
        raise ValueError("Choose a known search family and 1 to 32 iterations")
    return TEMPLATE.replace('SEARCH_FAMILY = "greedy"', f'SEARCH_FAMILY = "{family}"').replace(
        "ITERATIONS = 8", f"ITERATIONS = {iterations}"
    )


def preset(source: str) -> tuple[str, int]:
    family = re.search(r'^SEARCH_FAMILY = "(\w+)"$', source, re.M)
    iterations = re.search(r"^ITERATIONS = (\d{1,2})$", source, re.M)
    if family and iterations:
        name, count = family[1], int(iterations[1])
        if name in FAMILIES and 1 <= count <= 32 and source == variant(name, count):
            return name, count
    raise ImmutablePathViolationError("The built-in preset adapter accepts stock parameter edits")


def priority_threshold(bundle: JsonObject) -> int:
    text = bundle.get(PARAMETERS, '{"priority_threshold":0}')
    if isinstance(text, str):
        params = json.loads(text)
        if isinstance(params, dict) and set(params) == {"priority_threshold"}:
            threshold = params["priority_threshold"]
            if type(threshold) is int and 0 <= threshold <= 5:
                return threshold
    raise ValueError("Expected priority_threshold from 0 through 5")


class PresetOntology:
    """Narrow standalone adapter for the bundled synthetic presets."""

    def normalize(self, files: Mapping[str, bytes]) -> JsonObject:
        return {k: v.decode() for k, v in files.items()}

    def validate(self, payload: JsonObject) -> list[str]:
        source = payload.get(SCHEDULER)
        if set(payload) - {SCHEDULER, PARAMETERS} or not isinstance(source, str):
            raise ImmutablePathViolationError("Only the scheduler preset is editable")
        preset(source)
        priority_threshold(payload)
        return []

    def compute_digest(self, payload: JsonObject) -> str:
        return digest(self.serialize(payload))

    def serialize(self, payload: JsonObject) -> bytes:
        return canonical(payload)

    def deserialize(self, data: bytes) -> JsonObject:
        return TypeAdapter(JsonObject).validate_json(data)

    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:
        chunks: list[str] = []
        for path in sorted(set(base) | set(candidate)):
            left, right = str(base.get(path, "")), str(candidate.get(path, ""))
            chunks.extend(
                difflib.unified_diff(
                    left.splitlines(True), right.splitlines(True), "a/" + path, "b/" + path
                )
            )
        return UnifiedDiffPayload(diff="".join(chunks), label="Solver changes")


class SolverCodec:
    def __init__(
        self,
        root: Path,
        scoped: ScopedCodeOntologyAdapterPort | None,
        *,
        presets_only: bool = False,
    ) -> None:
        self.presets_only = presets_only
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)
        self.scoped = scoped
        self.ontology: OntologyAdapter = scoped if scoped is not None else PresetOntology()
        self.baseline = self.ontology.normalize(
            {SCHEDULER: TEMPLATE.encode(), PARAMETERS: (WORKSPACE / PARAMETERS).read_bytes()}
        )

    def inspect(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:
        if self.scoped:
            report = self.scoped.inspect_diff(base, candidate)
            if report.diagnostics or report.patch is None:
                raise ImmutablePathViolationError(
                    "Candidate rejected by scope policy",
                    details={
                        "diagnostics": [d.model_dump(mode="json") for d in report.diagnostics]
                    },
                )
            return report.patch
        if issues := self.ontology.validate(candidate):
            raise ImmutablePathViolationError(
                "Invalid solver", details={"violations": list(issues)}
            )
        return self.ontology.compute_diff(base, candidate)

    def sources(self, bundle: JsonObject) -> dict[str, str]:
        files = bundle
        if SCHEDULER not in files:
            raise ImmutablePathViolationError("Missing scheduler")
        priority_threshold(bundle)
        result: dict[str, str] = {}
        for path, source in files.items():
            if (
                path != PARAMETERS and not re.fullmatch(r"solver/heuristics/[a-zA-Z_]\w*\.py", path)
            ) or not isinstance(source, str):
                raise ImmutablePathViolationError("Unexpected runtime source path")
            result[path] = source
        return result

    def freeze(
        self,
        candidate_id: str,
        bundle: JsonObject,
        *,
        parents: tuple[str, ...] = (),
        generation: int = 0,
        operator: str = "incumbent",
    ) -> CandidateNode:
        self.inspect(self.baseline, bundle)
        sources = self.sources(bundle)
        if self.presets_only:
            PresetOntology().validate(bundle)
        data = self.ontology.serialize(bundle)
        sha = digest(data)
        if self.ontology.compute_digest(bundle) != sha:
            raise ValueError("Ontology serialization digest mismatch")
        dest = self.root / sha
        if not dest.exists():
            with TemporaryDirectory(dir=self.root) as tmp:
                staged = Path(tmp) / "artifact"
                staged.mkdir()
                for name, source in sources.items():
                    path = staged / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(source)
                (staged / "runner_entry.py").write_bytes((PACKAGE / "runner_entry.py").read_bytes())
                atomic_write(staged / "material", data)
                for entry in staged.rglob("*"):
                    entry.chmod(0o755 if entry.is_dir() else 0o444)
                try:
                    os.rename(staged, dest)
                except OSError:
                    if not dest.is_dir():
                        raise
        node = CandidateNode(
            candidate_id=candidate_id,
            parent_ids=parents,
            generation=generation,
            mutation_operator=operator,
            draft_ref=str(dest),
            artifact_sha256=sha,
            status="proposed",
            verdict="not_evaluated",
            created_at=now(),
        )
        self.directory(node)
        return node

    def payload(self, node: CandidateNode) -> JsonObject:
        path = self.root / node.artifact_sha256
        if node.draft_ref != str(path) or path.is_symlink() or (path / "material").is_symlink():
            raise ImmutablePathViolationError("Invalid frozen artifact reference")
        data = (path / "material").read_bytes()
        if digest(data) != node.artifact_sha256:
            raise ImmutablePathViolationError("Frozen artifact digest changed")
        return self.ontology.deserialize(data)

    def directory(self, node: CandidateNode) -> Path:
        folder = self.root / node.artifact_sha256
        expected = self.sources(self.payload(node))
        expected["runner_entry.py"] = (PACKAGE / "runner_entry.py").read_text()
        entries = tuple(folder.rglob("*"))
        if (
            any(p.is_symlink() for p in entries)
            or {p.relative_to(folder).as_posix() for p in entries if p.is_file()}
            != {*expected, "material"}
            or any((folder / p).read_bytes() != value.encode() for p, value in expected.items())
        ):
            raise ImmutablePathViolationError("Frozen runtime files changed")
        return folder

    def materialize(
        self, parent: CandidateNode, proposal: MutationProposal, *, candidate_id: str
    ) -> CandidateNode:
        if proposal.parent_candidate_id != parent.candidate_id or proposal.full_payload is None:
            raise ImmutablePathViolationError("Provide the normalized source bundle for its parent")
        self.inspect(self.payload(parent), proposal.full_payload)
        return self.freeze(
            candidate_id,
            proposal.full_payload,
            parents=(parent.candidate_id, *proposal.additional_parent_ids),
            generation=parent.generation + 1,
            operator=proposal.operator_id,
        )
