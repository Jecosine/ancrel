from typing import Annotated, Literal, Protocol

from ancrel_task_runtime.models import Identifier, WireModel
from pydantic import Field, FiniteFloat, PositiveInt

MeasuredQuantity = Annotated[FiniteFloat, Field(ge=0)]


class SandboxCapability(WireModel):
    os_isolation: bool
    network_policy: Literal["unrestricted", "deny"]
    max_memory_mb: PositiveInt | None
    max_cpu_seconds: PositiveInt | None
    max_output_bytes: PositiveInt | None
    max_concurrency: PositiveInt
    max_wall_seconds: PositiveInt | None = None
    read_only_root: bool = False
    runtime_healthy: bool | None = None

    def satisfies(self, required: "SandboxCapability") -> tuple[bool, tuple[str, ...]]:
        """Return unmet fields in stable order. An isolated run needs a positive probe.

        Resource maxima advertise the largest per-run limit the runner can grant and
        enforce. None requests no guarantee or advertises no enforcement. Concurrency
        bounds the runner's fixed semaphore, as in the v0.3 subprocess runner.
        """
        missing: list[str] = []
        if required.os_isolation and not self.os_isolation:
            missing.append("os_isolation")
        if required.network_policy == "deny" and self.network_policy != "deny":
            missing.append("network_policy")
        for name, wanted, capacity in (
            ("max_memory_mb", required.max_memory_mb, self.max_memory_mb),
            ("max_cpu_seconds", required.max_cpu_seconds, self.max_cpu_seconds),
            ("max_wall_seconds", required.max_wall_seconds, self.max_wall_seconds),
            ("max_output_bytes", required.max_output_bytes, self.max_output_bytes),
        ):
            if wanted is not None and (capacity is None or wanted > capacity):
                missing.append(name)
        if self.max_concurrency > required.max_concurrency:
            missing.append("max_concurrency")
        if required.read_only_root and not self.read_only_root:
            missing.append("read_only_root")
        needs_probe = required.os_isolation or required.network_policy == "deny"
        if self.runtime_healthy is False or (
            (needs_probe or required.runtime_healthy or required.read_only_root)
            and self.runtime_healthy is not True
        ):
            missing.append("runtime_healthy")
        return not missing, tuple(missing)


class SandboxExecutionSpec(WireModel):
    argv: list[str]
    requirements: SandboxCapability
    timeout_seconds: PositiveInt
    # Host-resolved, read-only inputs mounted at /workspace and /cases by OCI runners.
    candidate_directory: Identifier | None = None
    case_directory: Identifier | None = None


class SandboxResult(WireModel):
    exit_code: int
    stdout: str
    stderr: str
    cpu_seconds: MeasuredQuantity | None = None
    wall_seconds: MeasuredQuantity | None = None
    peak_memory_mb: MeasuredQuantity | None = None
    runtime_backend: Identifier | None = None


class SandboxRunner(Protocol):
    def declared_capabilities(self) -> SandboxCapability: ...
    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        """Reject requirements this runner cannot enforce before starting a process."""
        ...
