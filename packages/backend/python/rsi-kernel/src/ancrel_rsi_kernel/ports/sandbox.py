from typing import Literal, Protocol

from ancrel_task_runtime.models import WireModel
from pydantic import PositiveInt


class SandboxCapability(WireModel):
    os_isolation: bool
    network_policy: Literal["unrestricted", "deny"]
    max_memory_mb: PositiveInt | None
    max_cpu_seconds: PositiveInt | None
    max_output_bytes: PositiveInt | None
    max_concurrency: PositiveInt


class SandboxExecutionSpec(WireModel):
    argv: list[str]
    requirements: SandboxCapability
    timeout_seconds: PositiveInt


class SandboxResult(WireModel):
    exit_code: int
    stdout: str
    stderr: str


class SandboxRunner(Protocol):
    def declared_capabilities(self) -> SandboxCapability: ...
    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        """Reject requirements this runner cannot enforce before starting a process."""
        ...
