"""Composition lock resolution, digest pinning, capability denial, and offline replay tests."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest
from ancrel_research_workflow.composition import (
    SupportMatrix,
    lock_digest,
    replay_check_lock,
    resolve_manifest,
    validate_lock,
)
from ancrel_research_workflow.errors import CapabilityDeniedError, CompositionError
from ancrel_research_workflow.models import (
    Component,
    Driver,
    Interface,
    KitManifest,
    ManifestRequirements,
    Pin,
    Window,
)
from ancrel_rsi_solver_starter.app import create_app as create_solver_app
from ancrel_rsi_studio_template.app import create_app as create_studio_app
from fastapi.testclient import TestClient

H = "a" * 64
H2 = "b" * 64


def _fixture() -> tuple[KitManifest, SupportMatrix]:
    win = Window(min_inclusive="0.4.0", max_exclusive="0.5.0")
    wf_win = Window(min_inclusive="0.1.0", max_exclusive="0.2.0")
    wire_ids = ("cli-envelope", "composition-lock", "exploration", "memory-rule", "ref-bundle")
    spi_ids = ("driver", "ledger", "preference", "ref", "workflow")
    manifest = KitManifest(
        kind="KitManifest",
        kit=Component(id="ancrel-example-kit", version="1.0.0"),
        requires=ManifestRequirements(
            kernel=win,
            wire=tuple(Interface(id=i, major=1) for i in wire_ids),
            spi=tuple(Interface(id=i, major=1) for i in spi_ids),
        ),
        workflow=Component(id="ancrel-research-workflow", version="0.1.0"),
        policy=Component(id="review", version="1.0.0"),
        skill=Component(id="research", version="1.0.0"),
        drivers=(Driver(slot="source", component=Component(id="local.snapshot", version="1.0.0")),),
        allow=("read.approved", "draft.local", "brief.emit"),
        optional=("probe.run", "memory.read"),
    )
    artifacts = {
        ("ancrel-example-kit", "1.0.0"): H,
        ("ancrel-rsi-kernel", "0.4.0"): H,
        ("ancrel-task-runtime", "0.4.0"): H,
        ("ancrel-research-workflow", "0.1.0"): H,
        ("review", "1.0.0"): H,
        ("research", "1.0.0"): H,
        ("local.snapshot", "1.0.0"): H,
        **{(i, "1.0.0"): H for i in wire_ids},
        **{(i, "1.0.0"): H for i in spi_ids},
    }
    matrix = SupportMatrix(
        kernel_window=win,
        workflow_window=wf_win,
        kernel=Pin(id="ancrel-rsi-kernel", version="0.4.0", digest=H),
        task_runtime=Pin(id="ancrel-task-runtime", version="0.4.0", digest=H),
        workflow=Pin(id="ancrel-research-workflow", version="0.1.0", digest=H),
        wire={i: Pin(id=i, version="1.0.0", digest=H) for i in wire_ids},
        spi={i: Pin(id=i, version="1.0.0", digest=H) for i in spi_ids},
        artifacts=artifacts,
    )
    return manifest, matrix


def test_resolve_validate_and_offline_replay_lock() -> None:
    manifest, matrix = _fixture()
    lock = resolve_manifest(
        manifest,
        matrix,
        environment_digest=H,
        configured_optional=frozenset({"memory.read"}),
    )
    assert lock.optional == ("memory.read",)
    ld = lock_digest(lock)
    validate_lock(lock, ld, available_artifacts=matrix.artifacts)

    report = replay_check_lock(lock, available_artifacts=matrix.artifacts)
    assert report["reproducible"] is True
    assert report["missing_artifacts"] == []

    # Missing artifact reported cleanly offline without raising
    partial = {k: v for k, v in matrix.artifacts.items() if k != ("local.snapshot", "1.0.0")}
    offline = replay_check_lock(lock, available_artifacts=partial)
    assert offline["reproducible"] is False
    assert "local.snapshot@1.0.0" in offline["missing_artifacts"]  # type: ignore[operator]


def test_missing_artifact_unsupported_major_and_revoked_capability_denied() -> None:
    manifest, matrix = _fixture()
    # Missing artifact
    no_driver = {k: v for k, v in matrix.artifacts.items() if k != ("local.snapshot", "1.0.0")}
    m_missing = SupportMatrix(
        **{**matrix.__dict__, "artifacts": no_driver},
    )
    with pytest.raises(CompositionError, match="Missing pinned artifact"):
        resolve_manifest(manifest, m_missing, environment_digest=H)

    # Unsupported major
    bad_major = manifest.model_copy(
        update={
            "requires": manifest.requires.model_copy(
                update={"wire": (Interface(id="exploration", major=2),)}
            )
        }
    )
    with pytest.raises(CompositionError, match="Unsupported wire major"):
        resolve_manifest(bad_major, matrix, environment_digest=H)

    # Withdrawn required capability
    m_revoked = SupportMatrix(
        **{**matrix.__dict__, "revoked_capabilities": frozenset({"brief.emit"})}
    )
    with pytest.raises(CapabilityDeniedError, match="withdrawn"):
        resolve_manifest(manifest, m_revoked, environment_digest=H)

    # Digest drift on validate_lock
    lock = resolve_manifest(manifest, matrix, environment_digest=H)
    drifted = {**matrix.artifacts, ("review", "1.0.0"): H2}
    with pytest.raises(CompositionError, match="digest drift"):
        validate_lock(lock, lock_digest(lock), available_artifacts=drifted)


def _tree_digest(root: Path) -> str:
    h = hashlib.sha256()
    for path in sorted(p for p in root.rglob("*.py") if "__pycache__" not in p.parts):
        h.update(str(path.relative_to(root)).encode("utf-8"))
        h.update(b"\x00")
        h.update(path.read_bytes())
        h.update(b"\x00")
    return h.hexdigest()


def test_zero_source_edit_composition_of_migrated_hosts(tmp_path: Path) -> None:
    backend_root = Path(__file__).resolve().parents[2]
    studio_src = backend_root / "rsi-studio-template" / "src"
    solver_src = backend_root / "rsi-solver-starter" / "src"
    kernel_src = backend_root / "rsi-kernel" / "src"
    runtime_src = backend_root / "task-runtime" / "src"
    wf_src = backend_root / "research-workflow" / "src"

    before_hashes = {
        "studio": _tree_digest(studio_src),
        "solver": _tree_digest(solver_src),
        "kernel": _tree_digest(kernel_src),
        "runtime": _tree_digest(runtime_src),
        "workflow": _tree_digest(wf_src),
    }

    _, matrix = _fixture()
    win = Window(min_inclusive="0.4.0", max_exclusive="0.5.0")
    wire_ids = tuple(matrix.wire.keys())
    spi_ids = tuple(matrix.spi.keys())

    # Resolve lock pins for both migrated hosts against the same shared workflow version.
    host_specs = (
        ("ancrel-rsi-studio-template", "0.4.0", before_hashes["studio"], "studio.host"),
        ("ancrel-rsi-solver-starter", "0.4.0", before_hashes["solver"], "solver.host"),
    )
    updated_artifacts = dict(matrix.artifacts)
    updated_artifacts[("ancrel-rsi-kernel", "0.4.0")] = before_hashes["kernel"]
    updated_artifacts[("ancrel-task-runtime", "0.4.0")] = before_hashes["runtime"]
    updated_artifacts[("ancrel-research-workflow", "0.1.0")] = before_hashes["workflow"]
    for kit_id, kit_ver, kit_sha, driver_id in host_specs:
        updated_artifacts[(kit_id, kit_ver)] = kit_sha
        updated_artifacts[(driver_id, kit_ver)] = kit_sha

    pinned_matrix = SupportMatrix(
        **{
            **matrix.__dict__,
            "kernel": Pin(id="ancrel-rsi-kernel", version="0.4.0", digest=before_hashes["kernel"]),
            "task_runtime": Pin(
                id="ancrel-task-runtime", version="0.4.0", digest=before_hashes["runtime"]
            ),
            "workflow": Pin(
                id="ancrel-research-workflow",
                version="0.1.0",
                digest=before_hashes["workflow"],
            ),
            "artifacts": updated_artifacts,
        }
    )

    for kit_id, kit_ver, _kit_sha, driver_id in host_specs:
        manifest = KitManifest(
            kind="KitManifest",
            kit=Component(id=kit_id, version=kit_ver),
            requires=ManifestRequirements(
                kernel=win,
                wire=tuple(Interface(id=i, major=1) for i in wire_ids),
                spi=tuple(Interface(id=i, major=1) for i in spi_ids),
            ),
            workflow=Component(id="ancrel-research-workflow", version="0.1.0"),
            policy=Component(id="review", version="1.0.0"),
            skill=Component(id="research", version="1.0.0"),
            drivers=(Driver(slot="host", component=Component(id=driver_id, version=kit_ver)),),
            allow=("read.approved", "draft.local", "brief.emit"),
            optional=(),
        )
        lock = resolve_manifest(manifest, pinned_matrix, environment_digest=H)
        validate_lock(lock, lock_digest(lock), available_artifacts=updated_artifacts)
        assert replay_check_lock(lock, available_artifacts=updated_artifacts)["reproducible"]

    # Run both migrated hosts end-to-end with zero source edits.
    studio_app = create_studio_app(workspace=tmp_path / "studio-ws", data_dir=tmp_path / "studio")
    with TestClient(studio_app) as client:
        assert client.get("/api/v1/health").status_code == 200
        draft = client.post("/api/v1/drafts").json()
        ev = client.post("/api/v1/evals", json={"draft_id": draft["draft_id"]}).json()
        assert ev["receipt"]["state"] == "succeeded"

    solver_app = create_solver_app(root=tmp_path / "solver", mode="dev_trusted_local")
    with TestClient(solver_app) as client:
        assert client.get("/api/v1/health").json()["ready"] is True
        base = client.get("/api/v1/scope").json()["accepted_revision"]
        exp = client.post(
            "/api/v1/experiments",
            headers={"Idempotency-Key": "comp-solver-1"},
            json={
                "base_revision": base,
                "max_generations": 1,
                "max_evaluations": 1,
                "seed": 17,
                "wait": True,
            },
        ).json()
        assert exp["status"] in ("succeeded", "budget_exhausted")

    after_hashes = {
        "studio": _tree_digest(studio_src),
        "solver": _tree_digest(solver_src),
        "kernel": _tree_digest(kernel_src),
        "runtime": _tree_digest(runtime_src),
        "workflow": _tree_digest(wf_src),
    }
    assert after_hashes == before_hashes
