"""Bounded POSIX subprocess runner for workloads trusted to stay in their process group."""

import asyncio
import os
import signal
from tempfile import TemporaryDirectory

from .errors import SandboxCapabilityUnavailableError
from .ports.sandbox import SandboxCapability, SandboxExecutionSpec, SandboxResult
from .storage import InvalidRequestError


class _OutputCollector(asyncio.SubprocessProtocol):
    def __init__(self, cap: int) -> None:
        self.remaining = cap
        self.stdout = bytearray()
        self.stderr = bytearray()
        loop = asyncio.get_running_loop()
        self.done: asyncio.Future[bool] = loop.create_future()
        self.exited = asyncio.Event()

    def pipe_data_received(self, fd: int, data: bytes) -> None:
        kept = data[: self.remaining]
        (self.stdout if fd == 1 else self.stderr).extend(kept)
        self.remaining -= len(kept)
        if len(kept) < len(data) and not self.done.done():
            self.done.set_result(False)

    def process_exited(self) -> None:
        self.exited.set()

    def connection_lost(self, exc: Exception | None) -> None:
        if not self.done.done():
            self.done.set_result(exc is None)


class SubprocessSandboxRunner:
    def __init__(self, *, max_output_bytes: int = 65536, max_concurrency: int = 1) -> None:
        self._caps = SandboxCapability(
            os_isolation=False,
            network_policy="unrestricted",
            max_memory_mb=None,
            max_cpu_seconds=None,
            max_output_bytes=max_output_bytes,
            max_concurrency=max_concurrency,
        )
        self._slots = asyncio.Semaphore(max_concurrency)

    def declared_capabilities(self) -> SandboxCapability:
        return self._caps

    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        req = spec.requirements
        if (
            os.name != "posix"
            or req.os_isolation
            or req.network_policy == "deny"
            or req.max_cpu_seconds is not None
            or req.max_memory_mb is not None
            or req.max_concurrency < self._caps.max_concurrency
        ):
            raise SandboxCapabilityUnavailableError("Requested sandbox limits are unavailable")
        if not spec.argv or not spec.argv[0]:
            raise InvalidRequestError("An executable is required")
        configured = self._caps.max_output_bytes
        assert configured is not None
        cap = min(configured, req.max_output_bytes or configured)
        async with self._slots:
            with TemporaryDirectory() as cwd:
                capture = _OutputCollector(cap)
                proc, _ = await asyncio.get_running_loop().subprocess_exec(
                    lambda: capture,
                    *spec.argv,
                    cwd=cwd,
                    start_new_session=True,
                    env={"PATH": os.defpath, "HOME": cwd, "TMPDIR": cwd, "LC_ALL": "C"},
                    stdin=asyncio.subprocess.DEVNULL,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
                try:
                    async with asyncio.timeout(spec.timeout_seconds):
                        complete = await capture.done
                        code = (proc.get_returncode() or 0) if complete else 125
                except TimeoutError:
                    code = 124
                finally:
                    try:
                        os.killpg(proc.get_pid(), signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    # Closing owned pipes avoids waiting for EOF from unrelated processes.
                    proc.close()
                    await capture.exited.wait()
                return SandboxResult(
                    exit_code=code,
                    stdout=capture.stdout.decode(errors="ignore"),
                    stderr=capture.stderr.decode(errors="ignore"),
                )
