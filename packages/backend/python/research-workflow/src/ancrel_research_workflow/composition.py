"""Manifest resolution, lock validation, digest pinning, and offline replay checks."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from ancrel_task_runtime.models import Sha256

from .errors import CapabilityDeniedError, CompositionError
from .models import (
    Capability,
    Compatibility,
    Component,
    CompositionLock,
    Driver,
    Interface,
    KitManifest,
    Pin,
    PinnedDriver,
    Window,
    digest_value,
)


def parse_version(version: str) -> tuple[int, int, int]:
    parts = version.split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise CompositionError(f"Invalid exact version triple: {version!r}")
    return int(parts[0]), int(parts[1]), int(parts[2])


def check_window(window: Window, version: str, *, label: str) -> None:
    lo = parse_version(window.min_inclusive)
    hi = parse_version(window.max_exclusive)
    ver = parse_version(version)
    if lo >= hi:
        raise CompositionError(f"Empty compatibility window for {label}: [{lo}, {hi})")
    if not (lo <= ver < hi):
        raise CompositionError(
            f"Version {version} outside {label} window "
            f"[{window.min_inclusive}, {window.max_exclusive})"
        )


def _sorted_interfaces(items: Sequence[Interface]) -> tuple[Interface, ...]:
    ids = [i.id for i in items]
    if len(ids) != len(set(ids)):
        raise CompositionError("Duplicate interface id in manifest/matrix")
    return tuple(sorted(items, key=lambda i: i.id))


def _check_drivers(drivers: Sequence[Driver]) -> tuple[Driver, ...]:
    slots = [d.slot for d in drivers]
    if len(slots) != len(set(slots)):
        raise CompositionError("Duplicate driver slot in manifest")
    return tuple(sorted(drivers, key=lambda d: d.slot))


def _check_capabilities(allow: Sequence[Capability], optional: Sequence[Capability]) -> None:
    overlap = set(allow) & set(optional)
    if overlap:
        raise CompositionError(
            f"Capabilities must be disjoint between allow and optional: {sorted(overlap)}"
        )


def _canonical_manifest(manifest: KitManifest) -> dict[str, object]:
    raw = manifest.model_dump(mode="json", exclude_unset=True)
    raw["requires"]["wire"] = [
        i.model_dump(mode="json") for i in _sorted_interfaces(manifest.requires.wire)
    ]
    raw["requires"]["spi"] = [
        i.model_dump(mode="json") for i in _sorted_interfaces(manifest.requires.spi)
    ]
    raw["drivers"] = [d.model_dump(mode="json") for d in _check_drivers(manifest.drivers)]
    raw["allow"] = sorted(manifest.allow)
    raw["optional"] = sorted(manifest.optional)
    return raw


def manifest_digest(manifest: KitManifest) -> Sha256:
    _check_capabilities(manifest.allow, manifest.optional)
    return digest_value(_canonical_manifest(manifest))


def lock_digest(lock: CompositionLock) -> Sha256:
    """Compute H(CompositionLock) outside the lock body."""
    return digest_value(lock.model_dump(mode="json", exclude_unset=True))


@dataclass(frozen=True)
class SupportMatrix:
    kernel_window: Window
    workflow_window: Window
    kernel: Pin
    task_runtime: Pin
    workflow: Pin
    wire: Mapping[str, Pin]
    spi: Mapping[str, Pin]
    artifacts: Mapping[tuple[str, str], Sha256]
    revoked_capabilities: frozenset[Capability] = frozenset()
    supported_wire_majors: Mapping[str, frozenset[int]] | None = None
    supported_spi_majors: Mapping[str, frozenset[int]] | None = None

    def matrix_digest(self) -> Sha256:
        payload = {
            "kernel_window": self.kernel_window.model_dump(mode="json"),
            "workflow_window": self.workflow_window.model_dump(mode="json"),
            "kernel": self.kernel.model_dump(mode="json"),
            "task_runtime": self.task_runtime.model_dump(mode="json"),
            "workflow": self.workflow.model_dump(mode="json"),
            "wire": sorted(
                (p.model_dump(mode="json") for p in self.wire.values()),
                key=lambda x: x["id"],
            ),
            "spi": sorted(
                (p.model_dump(mode="json") for p in self.spi.values()),
                key=lambda x: x["id"],
            ),
            "artifacts": sorted(
                [{"id": k[0], "version": k[1], "digest": v} for k, v in self.artifacts.items()],
                key=lambda x: (x["id"], x["version"]),
            ),
        }
        return digest_value(payload)


def _pin_component(component: Component, matrix: SupportMatrix, label: str) -> Pin:
    digest = matrix.artifacts.get((component.id, component.version))
    if digest is None:
        raise CompositionError(
            f"Missing pinned artifact for {label} {component.id}@{component.version}",
            reason="ERR_MISSING_ARTIFACT",
        )
    return Pin(id=component.id, version=component.version, digest=digest)


def _major_of(version: str) -> int:
    return parse_version(version)[0]


def resolve_manifest(
    manifest: KitManifest,
    matrix: SupportMatrix,
    *,
    environment_digest: Sha256,
    configured_optional: frozenset[Capability] = frozenset(),
) -> CompositionLock:
    """Resolve a KitManifest into an immutable CompositionLock against the host SupportMatrix."""
    _check_capabilities(manifest.allow, manifest.optional)
    drivers = _check_drivers(manifest.drivers)
    wire_reqs = _sorted_interfaces(manifest.requires.wire)
    spi_reqs = _sorted_interfaces(manifest.requires.spi)

    # Check both declared and host kernel windows
    check_window(manifest.requires.kernel, matrix.kernel.version, label="manifest.kernel")
    check_window(matrix.kernel_window, matrix.kernel.version, label="matrix.kernel")
    check_window(matrix.workflow_window, manifest.workflow.version, label="matrix.workflow")
    if (manifest.workflow.id, manifest.workflow.version) != (
        matrix.workflow.id,
        matrix.workflow.version,
    ):
        raise CompositionError(
            f"Workflow mismatch: manifest requires {manifest.workflow.id}@"
            f"{manifest.workflow.version}, host provides "
            f"{matrix.workflow.id}@{matrix.workflow.version}"
        )

    # Enforce withdrawn/revoked capabilities on required allow list
    revoked_required = set(manifest.allow) & matrix.revoked_capabilities
    if revoked_required:
        raise CapabilityDeniedError(
            f"Required capabilities withdrawn by host: {sorted(revoked_required)}"
        )

    # Verify required wire/spi interface majors
    wire_pins: list[Pin] = []
    for req in wire_reqs:
        pin = matrix.wire.get(req.id)
        if pin is None:
            raise CompositionError(
                f"Missing required wire interface: {req.id}",
                reason="ERR_UNSUPPORTED_INTERFACE",
            )
        supported_majors = (
            matrix.supported_wire_majors.get(req.id, frozenset({_major_of(pin.version)}))
            if matrix.supported_wire_majors
            else frozenset({_major_of(pin.version)})
        )
        if req.major not in supported_majors or _major_of(pin.version) != req.major:
            raise CompositionError(
                f"Unsupported wire major for {req.id}: requested {req.major}, "
                f"host has {pin.version}",
                reason="ERR_UNSUPPORTED_MAJOR",
            )
        wire_pins.append(pin)

    spi_pins: list[Pin] = []
    for req in spi_reqs:
        pin = matrix.spi.get(req.id)
        if pin is None:
            raise CompositionError(
                f"Missing required SPI interface: {req.id}",
                reason="ERR_UNSUPPORTED_INTERFACE",
            )
        supported_majors = (
            matrix.supported_spi_majors.get(req.id, frozenset({_major_of(pin.version)}))
            if matrix.supported_spi_majors
            else frozenset({_major_of(pin.version)})
        )
        if req.major not in supported_majors or _major_of(pin.version) != req.major:
            raise CompositionError(
                f"Unsupported SPI major for {req.id}: requested {req.major}, "
                f"host has {pin.version}",
                reason="ERR_UNSUPPORTED_MAJOR",
            )
        spi_pins.append(pin)

    # Optional capabilities only apply if configured and not revoked
    effective_optional = tuple(
        sorted(
            c
            for c in manifest.optional
            if c in configured_optional and c not in matrix.revoked_capabilities
        )
    )

    pinned_drivers = tuple(
        PinnedDriver(slot=d.slot, component=_pin_component(d.component, matrix, f"driver:{d.slot}"))
        for d in drivers
    )

    compat = Compatibility(
        kernel=matrix.kernel_window,
        workflow=matrix.workflow_window,
        wire=wire_reqs,
        spi=spi_reqs,
        matrix_digest=matrix.matrix_digest(),
    )

    return CompositionLock(
        kind="CompositionLock",
        manifest_digest=manifest_digest(manifest),
        kit=_pin_component(manifest.kit, matrix, "kit"),
        kernel=matrix.kernel,
        task_runtime=matrix.task_runtime,
        workflow=_pin_component(manifest.workflow, matrix, "workflow"),
        policy=_pin_component(manifest.policy, matrix, "policy"),
        skill=_pin_component(manifest.skill, matrix, "skill"),
        wire=tuple(wire_pins),
        spi=tuple(spi_pins),
        drivers=pinned_drivers,
        environment_digest=environment_digest,
        compatibility=compat,
        allow=tuple(sorted(manifest.allow)),
        optional=effective_optional,
    )


def validate_lock(
    lock: CompositionLock,
    expected_lock_digest: Sha256,
    *,
    available_artifacts: Mapping[tuple[str, str], Sha256],
    revoked_capabilities: frozenset[Capability] = frozenset(),
) -> None:
    """Validate a pinned CompositionLock against expected digest, artifacts, and revocations."""
    actual = lock_digest(lock)
    if actual != expected_lock_digest:
        raise CompositionError(
            f"Lock digest mismatch: expected {expected_lock_digest}, got {actual}",
            reason="ERR_LOCK_DIGEST_MISMATCH",
        )
    _check_capabilities(lock.allow, lock.optional)
    check_window(lock.compatibility.kernel, lock.kernel.version, label="lock.kernel")
    check_window(lock.compatibility.workflow, lock.workflow.version, label="lock.workflow")

    revoked_required = set(lock.allow) & revoked_capabilities
    if revoked_required:
        raise CapabilityDeniedError(
            f"Pinned required capabilities have been revoked: {sorted(revoked_required)}"
        )

    pins_to_check: list[Pin] = [
        lock.kit,
        lock.kernel,
        lock.task_runtime,
        lock.workflow,
        lock.policy,
        lock.skill,
        *lock.wire,
        *lock.spi,
        *(d.component for d in lock.drivers),
    ]
    for pin in pins_to_check:
        found = available_artifacts.get((pin.id, pin.version))
        if found is None:
            raise CompositionError(
                f"Missing artifact for pinned component {pin.id}@{pin.version}",
                reason="ERR_MISSING_ARTIFACT",
            )
        if found != pin.digest:
            raise CompositionError(
                f"Artifact digest drift for {pin.id}@{pin.version}: "
                f"expected {pin.digest}, got {found}",
                reason="ERR_ARTIFACT_DIGEST_DRIFT",
            )


def replay_check_lock(
    lock: CompositionLock,
    *,
    available_artifacts: Mapping[tuple[str, str], Sha256],
) -> dict[str, object]:
    """Read-only offline inspection of a historical lock. Never raises on missing deps."""
    missing: list[str] = []
    mismatched: list[str] = []
    pins: list[Pin] = [
        lock.kit,
        lock.kernel,
        lock.task_runtime,
        lock.workflow,
        lock.policy,
        lock.skill,
        *lock.wire,
        *lock.spi,
        *(d.component for d in lock.drivers),
    ]
    for pin in pins:
        found = available_artifacts.get((pin.id, pin.version))
        if found is None:
            missing.append(f"{pin.id}@{pin.version}")
        elif found != pin.digest:
            mismatched.append(f"{pin.id}@{pin.version}")
    return {
        "lock_digest": lock_digest(lock),
        "reproducible": not missing and not mismatched,
        "missing_artifacts": missing,
        "mismatched_artifacts": mismatched,
    }
