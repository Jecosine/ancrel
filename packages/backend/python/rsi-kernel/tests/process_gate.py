"""A loopback connection doubles as readiness signal and process lifetime witness."""

import asyncio
import socket
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager, suppress
from typing import Any
from unittest.mock import patch

import pytest
from ancrel_rsi_kernel.ports.sandbox import SandboxResult


@contextmanager
def listener() -> Iterator[socket.socket]:
    with socket.create_server(("127.0.0.1", 0)) as server:
        server.settimeout(15)
        yield server


def child_script(server: socket.socket) -> str:
    return (
        "import socket\n"
        f"peer = socket.create_connection({server.getsockname()!r}, timeout=30)\n"
        "peer.sendall(b'R')\n"
        "assert peer.recv(1) == b'G'\n"
        "peer.sendall(b'A')\n"
    )


def wait_ready(server: socket.socket) -> socket.socket:
    peer, _ = server.accept()
    peer.settimeout(10)
    try:
        assert peer.recv(1) == b"R"
    except BaseException:
        peer.close()
        raise
    return peer


def assert_reaped(peer: socket.socket) -> None:
    # A surviving descendant would acknowledge the explicit continue command.
    with suppress(BrokenPipeError, ConnectionResetError):
        peer.sendall(b"G")
        assert peer.recv(1) == b"", "child still running after sandbox cleanup"


async def assert_cleanup(
    server: socket.socket, run: Coroutine[Any, Any, SandboxResult], *, cancel: bool
) -> None:
    # Keep the real asyncio cancellation and the runner's timeout handler, but
    # let the test expire the deadline only after the child has connected.
    deadline = asyncio.timeout(30)
    armed = asyncio.Event()

    def timeout(seconds: float) -> asyncio.Timeout:
        armed.set()
        return deadline

    with patch("ancrel_rsi_kernel.sandbox.asyncio", wraps=asyncio) as api:
        api.subprocess = asyncio.subprocess
        api.timeout.side_effect = timeout
        task = asyncio.create_task(run)
        try:
            with await asyncio.to_thread(wait_ready, server) as peer:
                await asyncio.wait_for(armed.wait(), 10)
                assert not task.done()
                if cancel:
                    task.cancel()
                    with pytest.raises(asyncio.CancelledError):
                        await asyncio.wait_for(task, 10)
                else:
                    deadline.reschedule(asyncio.get_running_loop().time())
                    assert (await asyncio.wait_for(task, 10)).exit_code == 124
                await asyncio.to_thread(assert_reaped, peer)
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
