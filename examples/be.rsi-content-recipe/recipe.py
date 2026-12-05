"""Publish and revert Markdown/YAML material in a disposable, branch-pinned repository."""

import asyncio
import subprocess
from contextlib import aclosing, closing
from pathlib import Path
from tempfile import TemporaryDirectory

from ancrel_rsi_evolution import CodeMutationDiagnostic, ScopedCodePolicy, ScopedFileOntologyAdapter
from ancrel_rsi_kernel import GitCommitAdapter
from ancrel_rsi_kernel.artifacts import LocalArtifactStore
from ancrel_rsi_kernel.drafts import DraftStore
from ancrel_rsi_kernel.evaluation import EvalGate
from ancrel_rsi_kernel.models import (
    CommandContext,
    EvaluationRun,
    EvaluationSuite,
    ExternalRevert,
    PerCaseOutcome,
)
from ancrel_rsi_kernel.preview import ReleasePreviewManager
from ancrel_rsi_kernel.storage import KernelDatabase, digest
from ancrel_rsi_kernel.writeback import WritebackJournal
from ancrel_task_runtime.models import CreateTaskRequest, JsonObject, RunRecord, TransitionCommand
from ancrel_task_runtime.sqlite_store import SQLiteTaskStore
from ancrel_task_runtime.sse import stream_task_events

TARGET = "git://review/content"
SCOPE = "handbook"
TIERS = ("editorial",)


def check_document(path: str, text: str) -> tuple[CodeMutationDiagnostic, ...]:
    """This repository requires a Markdown heading or a single YAML title field."""
    if path.endswith(".md") and not text.startswith("# "):
        message = "Start the document with a level-one heading"
    elif path.endswith(".yaml") and not (
        len(text.splitlines()) == 1 and text.startswith("title: ") and text[7:].strip()
    ):
        message = "Use a single nonempty title field"
    else:
        return ()
    return (CodeMutationDiagnostic(code="missing_title", message=message, path=path, line=1),)


def git(repo: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args]).decode().strip()


def seed(repo: Path) -> None:
    (repo / "content").mkdir(parents=True)
    git(repo, "init", "-q", "-b", "review")
    (repo / "content/index.md").write_text("# Handbook\n", encoding="utf-8")
    (repo / "content/meta.yaml").write_text("title: Handbook\n", encoding="utf-8")
    (repo / "policy.txt").write_text("Keep titles consistent.\n", encoding="utf-8")
    git(repo, "add", "content", "policy.txt")
    git(repo, "-c", "user.name=Editor", "-c", "user.email=editor@local", "commit", "-qm", "Seed")


def evaluate(files: JsonObject, material: bytes) -> EvaluationRun:
    """Evaluate the exact serialized draft against the repository's editorial rule."""
    cases = ["matching-titles"]
    gate = EvalGate(TIERS)
    suite = EvaluationSuite(suite_id="handbook-checks", tier=TIERS[0], case_ids=cases)
    inputs = gate.freeze_inputs([suite], digest(material))
    page, metadata = files["content/index.md"], files["content/meta.yaml"]
    matches = (
        isinstance(page, str)
        and isinstance(metadata, str)
        and page.splitlines()[0] == "# " + metadata.removeprefix("title: ").strip()
    )
    outcome = PerCaseOutcome(
        case_id=cases[0],
        verdict="passed" if matches else "failed",
        trust_level="verified",
        violations=[] if matches else ["Page and catalog titles must match"],
    )
    return gate.summarize(inputs, [outcome])


def notify(tasks: SQLiteTaskStore, run: RunRecord, kind: str, release: str, repo: Path) -> int:
    event = tasks.append_event_and_transition(
        TransitionCommand(
            task_id=run.task_id,
            run_id=run.run_id,
            fence=run.fence,
            lease_owner="content-host",
            type="artifact_emitted",
            payload={
                "kind": kind,
                "release_id": release,
                "git_commit": git(repo, "rev-parse", "HEAD"),
            },
            correlation_id="handbook-review",
            dedup_key=f"{kind}/{release}",
        )
    )
    return event.seq


async def replay(tasks: SQLiteTaskStore, task: str, cursor: int) -> None:
    async with aclosing(stream_task_events(tasks, task, last_event_id=cursor)) as events:
        print(await anext(events), end="")


def publish_and_revert(root: Path, tasks: SQLiteTaskStore, run: RunRecord) -> None:
    repo = root / "content-repo"
    seed(repo)
    immutable = ("policy.txt",)
    policy = ScopedCodePolicy(
        mutable_globs=("content/**/*.md", "content/**/*.yaml"),
        immutable_globs=immutable,
        immutable_manifest_sha256=ScopedFileOntologyAdapter.immutable_manifest(repo, immutable),
    )
    ontology = ScopedFileOntologyAdapter(repo, policy=policy, validators=[check_document])
    db = KernelDatabase(root / "journal.sqlite")
    artifacts = LocalArtifactStore(root / "blobs")
    drafts = DraftStore(db, artifacts, ontology, root / "drafts")
    adapter = GitCommitAdapter(repo, expected_branch="review", allowed_paths=("content",))
    journal = WritebackJournal(db, artifacts, adapter)
    previews = ReleasePreviewManager(journal, tier_order=TIERS)

    files = ontology.normalize(
        {
            path.relative_to(repo).as_posix(): path.read_bytes()
            for path in (repo / "content").iterdir()
        }
    )
    baseline = drafts.initialize(SCOPE, files)
    draft = drafts.open(SCOPE, baseline.revision_id)
    candidate: JsonObject = {
        "content/index.md": "# Field guide\n\nStart here.\n",
        "content/meta.yaml": "title: Field guide\n",
    }
    draft, change = drafts.update(
        draft.draft_id,
        candidate,
        base_revision=baseline.revision_id,
        expected_draft_revision=draft.draft_revision,
    )
    material = drafts.material(draft.draft_id)
    preview = previews.create(
        scope_id=SCOPE,
        base_revision=baseline.revision_id,
        material=material,
        evaluation=evaluate(ontology.deserialize(material), material),
        diff=change.patch,
        target_uri=TARGET,
    )
    # In a service this identity and approval reason come from the authenticated reviewer.
    ctx = CommandContext(
        scope_id=SCOPE,
        actor="editor",
        capabilities=["human", "release.publish", "release.revert_external"],
        base_revision=baseline.revision_id,
        command_id="accept-handbook",
        idempotency_key="accept-handbook",
        trace_id="handbook-review",
    )
    release = previews.submit(
        preview.preview_id, material=material, ctx=ctx, reason="Reviewed both title changes"
    )
    assert adapter.verify_applied(TARGET, digest(material))
    committed = notify(tasks, run, "release_committed", release.release_id, repo)
    asyncio.run(replay(tasks, run.task_id, committed - 1))

    request = ExternalRevert(
        kind="external_revert",
        release_id=release.release_id,
        actor=ctx.actor,
        target_uri=TARGET,
        expected_target_digest=digest(material),
    )
    undo = ctx.model_copy(
        update={"command_id": "undo-handbook", "idempotency_key": "undo-handbook"}
    )
    result = journal.revert_external(request, artifacts.read(baseline.artifact), undo)
    assert result.post_digest == baseline.artifact.sha256
    assert git(repo, "status", "--porcelain") == ""
    notify(tasks, run, "release_reverted", release.release_id, repo)
    asyncio.run(replay(tasks, run.task_id, committed))


def main() -> None:
    with (
        TemporaryDirectory() as temp,
        closing(SQLiteTaskStore(Path(temp) / "tasks.sqlite")) as tasks,
    ):
        tasks.migrate()
        tasks.create_task(
            CreateTaskRequest(
                scope_id=SCOPE,
                task_type="publish",
                created_by="editor",
                trace_id="handbook-review",
                payload={},
            )
        )
        run = tasks.claim_next_run("content-host", 120)
        assert run is not None
        publish_and_revert(Path(temp), tasks, run)


if __name__ == "__main__":
    main()
