"""Bounded execution for trusted local commands and isolated OCI workloads."""

import asyncio
import math
import os
import re
import shutil
import signal
import subprocess
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from .errors import SandboxCapabilityUnavailableError
from .ports.sandbox import SandboxCapability, SandboxExecutionSpec, SandboxResult
from .storage import InvalidRequestError


def require_capabilities(caps: SandboxCapability, required: SandboxCapability) -> None:
    ok, missing = caps.satisfies(required)
    if not ok:
        raise SandboxCapabilityUnavailableError(
            "Unavailable sandbox capabilities: " + ", ".join(missing),
            details={"unmet": list(missing)},
        )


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


async def _capture(
    argv: list[str], cap: int, wall_seconds: float, cwd: str | None = None
) -> SandboxResult:
    started = time.monotonic()
    capture = _OutputCollector(cap)
    proc, _ = await asyncio.get_running_loop().subprocess_exec(
        lambda: capture,
        *argv,
        cwd=cwd,
        start_new_session=True,
        env={"PATH": os.defpath, "HOME": cwd, "TMPDIR": cwd, "LC_ALL": "C"} if cwd else None,
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        async with asyncio.timeout(wall_seconds):
            complete = await capture.done
            code = (proc.get_returncode() or 0) if complete else 125
    except TimeoutError:
        code = 124
    finally:
        try:
            os.killpg(proc.get_pid(), signal.SIGKILL)
        except ProcessLookupError:
            pass
        proc.close()
        await capture.exited.wait()
    return SandboxResult(
        exit_code=code,
        stdout=capture.stdout.decode(errors="ignore"),
        stderr=capture.stderr.decode(errors="ignore"),
        wall_seconds=time.monotonic() - started,
    )


class SubprocessSandboxRunner:
    def __init__(
        self,
        *,
        max_output_bytes: int = 65536,
        max_concurrency: int = 1,
        max_wall_seconds: int | None = None,
    ) -> None:
        self._caps = SandboxCapability(
            os_isolation=False,
            network_policy="unrestricted",
            max_memory_mb=None,
            max_cpu_seconds=None,
            max_output_bytes=max_output_bytes,
            max_concurrency=max_concurrency,
            max_wall_seconds=max_wall_seconds,
            runtime_healthy=False if os.name != "posix" else None,
        )
        self._slots = asyncio.Semaphore(max_concurrency)

    def declared_capabilities(self) -> SandboxCapability:
        return self._caps

    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        caps = self.declared_capabilities()
        require_capabilities(caps, spec.requirements)
        if not spec.argv or not spec.argv[0]:
            raise InvalidRequestError("An executable is required")
        cap = spec.requirements.max_output_bytes or caps.max_output_bytes
        assert cap is not None
        wall = min(
            spec.timeout_seconds,
            spec.requirements.max_wall_seconds or caps.max_wall_seconds or spec.timeout_seconds,
        )
        async with self._slots:
            with TemporaryDirectory() as cwd:
                result = await _capture(spec.argv, cap, wall, cwd)
                return result.model_copy(update={"runtime_backend": "subprocess"})


class ContainerSandboxRunner:
    """Run commands in single-use, digest-pinned Linux containers on cgroups v2.

    The host preloads the image. It supplies /bin/sleep and /bin/cat, independent
    of the workload language. The sleeping init keeps the cgroup alive for final
    accounting and limits container lifetime independently of the host process.
    """

    def __init__(
        self,
        image: str,
        *,
        runtime_binary: str | None = None,
        socket: str | None = None,
        capabilities: SandboxCapability | None = None,
        cpus: float = 1.0,
        pids_limit: int = 64,
        tmpfs_mb: int = 64,
        probe_timeout: float = 3.0,
    ) -> None:
        if not re.fullmatch(r"(?:[a-zA-Z0-9][^\s@]*@)?sha256:[0-9a-f]{64}", image):
            raise ValueError("An immutable image digest is required")
        if not math.isfinite(cpus) or cpus < 0.01 or pids_limit < 2 or tmpfs_mb < 1:
            raise ValueError("Invalid container resource limits")
        if not math.isfinite(probe_timeout) or probe_timeout <= 0:
            raise ValueError("Invalid daemon probe timeout")
        self.image = image
        self._caps = capabilities or SandboxCapability(
            os_isolation=True,
            network_policy="deny",
            read_only_root=True,
            max_memory_mb=512,
            max_cpu_seconds=60,
            max_wall_seconds=120,
            max_output_bytes=65536,
            max_concurrency=1,
        )
        self._cpus = cpus
        self._pids = pids_limit
        self._tmpfs = tmpfs_mb
        self._probe_timeout = probe_timeout
        self._candidates = [runtime_binary] if runtime_binary else ["docker", "podman"]
        self._socket = socket
        self._cli: tuple[str, ...] = ()
        self._backend = ""
        self._slots = asyncio.Semaphore(self._caps.max_concurrency)
        self.probe_health()

    def probe_health(self) -> bool:
        for candidate in self._candidates:
            path = shutil.which(candidate)
            if path is None:
                continue
            backend = "podman" if "podman" in Path(candidate).name else "docker"
            prefix: tuple[str, ...] = (path,)
            if self._socket:
                endpoint = self._socket if "://" in self._socket else "unix://" + self._socket
                prefix += ("--url" if backend == "podman" else "--host", endpoint)
            # Check the daemon's OS/cgroup generation and, for Podman, rootless operation.
            template = (
                "{{.OSType}} {{.CgroupVersion}}"
                if backend == "docker"
                else "{{.Host.OS}} {{.Host.CgroupVersion}} {{.Host.Security.Rootless}}"
            )
            try:
                result = subprocess.run(
                    [*prefix, "info", "--format", template],
                    capture_output=True,
                    timeout=self._probe_timeout,
                    check=False,
                )
            except (OSError, subprocess.TimeoutExpired):
                continue
            expected = b"linux 2" if backend == "docker" else b"linux v2 true"
            if result.returncode == 0 and result.stdout.strip().lower() == expected:
                self._cli, self._backend = prefix, backend
                return True
        self._cli, self._backend = (), ""
        return False

    def declared_capabilities(self) -> SandboxCapability:
        healthy = self.probe_health()
        return self._caps.model_copy(
            update={
                "runtime_healthy": healthy,
                "os_isolation": healthy,
                "read_only_root": healthy,
                "network_policy": "deny" if healthy else "unrestricted",
            }
        )

    @staticmethod
    def _mount(directory: str, destination: str) -> str:
        source = Path(directory).resolve(strict=True)
        if not source.is_dir() or ":" in str(source):
            raise InvalidRequestError("Expected a host-resolved bind mount directory")
        return f"{source}:{destination}:ro"

    async def _control(
        self,
        cli: tuple[str, ...],
        *args: str,
    ) -> subprocess.CompletedProcess[bytes]:
        try:
            return await asyncio.to_thread(
                subprocess.run,
                [*cli, *args],
                capture_output=True,
                timeout=self._probe_timeout,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise SandboxCapabilityUnavailableError("OCI control command unavailable") from exc

    async def _remove(self, cli: tuple[str, ...], name: str) -> None:
        for _ in range(2):
            try:
                result = await self._control(cli, "rm", "-f", name)
            except SandboxCapabilityUnavailableError:
                continue
            if result.returncode == 0 or any(
                reason in result.stderr.lower()
                for reason in (b"no such container", b"no container with")
            ):
                return
        raise SandboxCapabilityUnavailableError(f"Could not confirm removal of {name}")

    async def _metrics(self, cli: tuple[str, ...], name: str) -> tuple[float | None, float | None]:
        result = await self._control(
            cli,
            "exec",
            name,
            "/bin/cat",
            "/sys/fs/cgroup/cpu.stat",
            "/sys/fs/cgroup/memory.peak",
        )
        cpu = re.search(rb"^usage_usec (\d+)$", result.stdout, re.M)
        peak = re.search(rb"^(\d+)$", result.stdout, re.M)
        return (int(cpu[1]) / 1_000_000 if cpu else None, int(peak[1]) / 1048576 if peak else None)

    async def _check_limits(
        self,
        cli: tuple[str, ...],
        name: str,
        rate: float,
        memory: int,
    ) -> None:
        paths = ["cpu.max", "memory.max", "memory.swap.max", "pids.max"]
        result = await self._control(
            cli,
            "exec",
            name,
            "/bin/cat",
            *["/sys/fs/cgroup/" + path for path in paths],
        )
        missing = []
        try:
            quota, period, mem_bytes, swap, pids = map(int, result.stdout.split())
            if not 0 < quota <= rate * period + 0.001:
                missing.append("max_cpu_seconds")
            if not 0 < mem_bytes <= memory * 1048576 or swap != 0:
                missing.append("max_memory_mb")
            if not 0 < pids <= self._pids:
                missing.append("pids_limit")
        except ValueError:
            missing = ["max_cpu_seconds", "max_memory_mb", "pids_limit"]
        if missing or result.returncode:
            raise SandboxCapabilityUnavailableError(
                "Container cgroup limits could not be verified", details={"unmet": list(missing)}
            )

    async def run(self, spec: SandboxExecutionSpec) -> SandboxResult:
        if not spec.argv or not spec.argv[0]:
            raise InvalidRequestError("An executable is required")
        async with self._slots:
            caps = await asyncio.to_thread(self.declared_capabilities)
            require_capabilities(caps, spec.requirements)
            cli, backend = self._cli, self._backend
            if not cli:
                raise SandboxCapabilityUnavailableError("OCI daemon is unavailable")
            req = spec.requirements
            memory = req.max_memory_mb or caps.max_memory_mb or 512
            output = req.max_output_bytes or caps.max_output_bytes or 65536
            wall = min(
                spec.timeout_seconds,
                req.max_wall_seconds or caps.max_wall_seconds or spec.timeout_seconds,
            )
            budget = req.max_cpu_seconds or caps.max_cpu_seconds
            # Bound aggregate CPU across forks. RLIMIT_CPU alone resets for each new
            # process. Budget every CFS period over the independent init lifetime,
            # including a margin for period alignment, startup and teardown.
            lifetime = wall + 2
            if budget is not None:
                lifetime = min(lifetime, budget * 100 - 2)
                wall = min(wall, lifetime - 2)
            rate = min(self._cpus, budget / (lifetime + 2)) if budget else self._cpus
            rate = math.floor(rate * 100_000) / 100_000
            name = "ancrel-" + uuid4().hex
            flags = [
                "run",
                "--detach",
                "--rm",
                "--pull=never",
                "--name",
                name,
                "--network=none",
                "--read-only",
                "--cgroupns=private",
                "--tmpfs",
                f"/tmp:rw,noexec,nosuid,size={self._tmpfs}m",
                "--cap-drop=ALL",
                "--security-opt=no-new-privileges:true",
                "--user",
                "65534:65534",
                f"--cpus={rate}",
                f"--memory={memory}m",
                f"--memory-swap={memory}m",
                f"--pids-limit={self._pids}",
                "--log-driver=none",
            ]
            # Docker client configuration and Podman's environment can contain proxy
            # URLs with credentials. Override the automatic injection on both runtimes.
            for proxy in ("HTTP_PROXY", "HTTPS_PROXY", "FTP_PROXY", "NO_PROXY", "ALL_PROXY"):
                flags.extend(["--env", proxy + "=", "--env", proxy.lower() + "="])
            for directory, dest in (
                (spec.candidate_directory, "/workspace"),
                (spec.case_directory, "/cases"),
            ):
                if directory is not None:
                    flags.extend(["-v", self._mount(directory, dest)])
            if spec.candidate_directory:
                flags.append("--workdir=/workspace")
            if budget:
                flags.append(f"--ulimit=cpu={budget}:{budget}")
            flags.extend(["--entrypoint=/bin/sleep", self.image, str(lifetime)])
            start = time.monotonic()
            deadline = start + wall
            container_id = name
            launch = asyncio.create_task(self._control(cli, *flags))
            cpu = peak = None
            try:
                # Drain an in-flight create before removal, including on cancellation.
                try:
                    launched = await asyncio.shield(launch)
                finally:
                    await launch
                if launched.returncode:
                    raise SandboxCapabilityUnavailableError("OCI container could not start")
                cid = launched.stdout.strip()
                if not re.fullmatch(rb"[0-9a-f]{64}", cid):
                    raise SandboxCapabilityUnavailableError("OCI runtime returned no container ID")
                container_id = cid.decode("ascii")
                await self._check_limits(cli, container_id, rate, memory)
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    result = SandboxResult(exit_code=124, stdout="", stderr="")
                else:
                    result = await _capture(
                        [*cli, "exec", container_id, *spec.argv], output, remaining
                    )
                if result.exit_code not in (124, 125):
                    try:
                        cpu, peak = await self._metrics(cli, container_id)
                    except SandboxCapabilityUnavailableError:
                        pass
            finally:
                await self._remove(cli, container_id)
            return result.model_copy(
                update={
                    "cpu_seconds": cpu,
                    "peak_memory_mb": peak,
                    "wall_seconds": time.monotonic() - start,
                    "runtime_backend": backend,
                }
            )
