import difflib
import json
import os
from collections.abc import Mapping
from hashlib import sha256
from pathlib import Path

import pytest
from ancrel_rsi_kernel.artifacts import LocalArtifactStore, atomic_write
from ancrel_rsi_kernel.drafts import DraftStore
from ancrel_rsi_kernel.errors import RevisionConflictError
from ancrel_rsi_kernel.evaluation import EvalGate
from ancrel_rsi_kernel.models import (
    CommandContext,
    EvaluationSuite,
    ExternalRevert,
    PerCaseOutcome,
    UnifiedDiffPayload,
)
from ancrel_rsi_kernel.ports.commit import ApplyResult, TargetSnapshot
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.storage import KernelDatabase
from ancrel_rsi_kernel.writeback import WritebackJournal
from ancrel_task_runtime.models import JsonObject
from pydantic import JsonValue

SCHEMAS = Path(__file__).resolve().parents[5] / "schemas"
BASE = b"Write a summary.\n"
CANDIDATE = b"Write a concise summary.\n"


def vector(number: int) -> list[dict[str, JsonValue]]:
    path = next((SCHEMAS / "golden-vectors/rsi-v1").glob(f"{number:02}-*.json"))
    return json.loads(path.read_text())["records"]


class TextAdapter:
    def normalize(self, files: Mapping[str, bytes]) -> JsonObject:
        return self.deserialize(files["summary.txt"])

    def validate(self, payload: JsonObject) -> list[str]:
        return [] if isinstance(payload.get("text"), str) else ["text is required"]

    def serialize(self, payload: JsonObject) -> bytes:
        return str(payload["text"]).encode()

    def deserialize(self, data: bytes) -> JsonObject:
        return {"text": data.decode()}

    def compute_digest(self, payload: JsonObject) -> str:
        return sha256(self.serialize(payload)).hexdigest()

    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:
        return UnifiedDiffPayload(
            label="summary.txt",
            diff="".join(
                difflib.unified_diff(
                    str(base["text"]).splitlines(True),
                    str(candidate["text"]).splitlines(True),
                    fromfile="a/summary.txt",
                    tofile="b/summary.txt",
                )
            ),
        )


class TargetAdapter:
    supports_external_revert = True

    def __init__(self, root: Path, crash: bool = False) -> None:
        self.path = root / "target"
        self.crash = crash

    def inspect_target(self, uri: str) -> TargetSnapshot:
        assert uri == "summaries/current.txt"
        return TargetSnapshot(digest=sha256(self.path.read_bytes()).hexdigest())

    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        if self.inspect_target(uri).digest != expected_digest:
            raise RevisionConflictError("Target changed")
        atomic_write(self.path, payload)
        if self.crash:
            os._exit(19)
        return ApplyResult(post_digest=sha256(payload).hexdigest())

    def verify_applied(self, uri: str, expected_post_digest: str) -> bool:
        return self.inspect_target(uri).digest == expected_post_digest

    def revert_external(self, request: ExternalRevert, previous_payload: bytes) -> ApplyResult:
        return self.apply_conditional(
            request.target_uri, request.expected_target_digest, previous_payload
        )


class Services:
    def __init__(self, root: Path, *, crash: bool = False) -> None:
        self.db = KernelDatabase(root / "kernel.db")
        self.artifacts = LocalArtifactStore(root / "blobs")
        self.codec = TextAdapter()
        self.drafts = DraftStore(self.db, self.artifacts, self.codec, root / "work")
        self.target = TargetAdapter(root, crash)
        self.journal = WritebackJournal(self.db, self.artifacts, self.target)
        self.previews = ReleasePreviewManager(self.journal)

    def context(self, base_revision: str) -> CommandContext:
        return CommandContext(
            scope_id="demo",
            actor="reviewer",
            capabilities=["human", "release.publish", "release.rollback_internal"],
            base_revision=base_revision,
            command_id="op",
            trace_id="trace",
            idempotency_key="key",
        )

    def preview(self, verdict_index: int = 3) -> tuple[str, CommandContext]:
        base = self.drafts.accepted("demo")
        records = vector(6)
        suites = [EvaluationSuite.model_validate(r) for r in records[:3]]
        ctx = EvalGate.freeze_inputs(suites, sha256(CANDIDATE).hexdigest())
        report = records[verdict_index]
        outcomes = [PerCaseOutcome.model_validate(c) for c in report["outcomes"]]
        run = EvalGate.summarize(ctx, outcomes, eval_run_id=report["eval_run_id"])
        preview = self.previews.create(
            scope_id="demo",
            base_revision=base.revision_id,
            material=CANDIDATE,
            evaluation=run,
            diff=self.codec.compute_diff(
                self.codec.deserialize(BASE), self.codec.deserialize(CANDIDATE)
            ),
            target_uri="summaries/current.txt",
        )
        return preview.preview_id, self.context(base.revision_id)


@pytest.fixture
def host(tmp_path: Path) -> Services:
    services = Services(tmp_path)
    services.target.path.write_bytes(BASE)
    services.drafts.initialize("demo", services.codec.deserialize(BASE))
    return services
