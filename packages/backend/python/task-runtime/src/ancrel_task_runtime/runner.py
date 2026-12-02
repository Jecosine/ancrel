"""Async worker pool with bounded claims, independent renewal and lease recovery."""

import asyncio
from collections.abc import Iterable
from contextlib import suppress
from uuid import uuid4

from .context import RunContext, TaskCancelledError
from .errors import InvalidStateTransitionError, StaleFenceError
from .models import RunLease, RunOutcome, RunRecord
from .ports import TaskExecutor
from .sqlite_store import SQLiteTaskStore


class TaskRunner:
    def __init__(
        self,
        store: SQLiteTaskStore,
        executors: Iterable[TaskExecutor] = (),
        *,
        owner_id: str | None = None,
        max_concurrency: int = 1,
        lease_seconds: int = 30,
        heartbeat_seconds: float | None = None,
        poll_seconds: float = 0.25,
        recovery_seconds: float = 5,
    ) -> None:
        heartbeat = lease_seconds / 3 if heartbeat_seconds is None else heartbeat_seconds
        if (
            max_concurrency < 1
            or lease_seconds < 1
            or not 0 < heartbeat < lease_seconds
            or min(recovery_seconds, poll_seconds) <= 0
        ):
            raise ValueError("Invalid worker limits or lease timings")
        self.store = store
        self.owner_id = owner_id or str(uuid4())
        self._limit = max_concurrency
        self._slots = asyncio.Semaphore(max_concurrency)
        self._lease_seconds = lease_seconds
        self._heartbeat_seconds = heartbeat
        self._poll_seconds = poll_seconds
        self._recovery_seconds = recovery_seconds
        self._executors: dict[str, TaskExecutor] = {}
        for executor in executors:
            self.register(executor)

    def register(self, executor: TaskExecutor) -> None:
        if not executor.task_type or executor.task_type in self._executors:
            raise ValueError("Task type must be nonempty and unique")
        self._executors[executor.task_type] = executor

    async def _heartbeat(self, lease: RunLease) -> None:
        while True:
            await asyncio.sleep(self._heartbeat_seconds)
            await asyncio.to_thread(
                self.store.renew_lease,
                lease.run_id,
                self.owner_id,
                lease.fence,
                self._lease_seconds,
            )

    async def _execute(self, run: RunRecord) -> None:
        lease = RunLease(
            task_id=run.task_id, run_id=run.run_id, lease_owner=self.owner_id, fence=run.fence
        )
        ctx = RunContext(self.store, lease)
        executor = self._executors[self.store.get_task_head(run.task_id).task_type]
        work = asyncio.create_task(executor.execute(ctx))
        heartbeat = asyncio.create_task(self._heartbeat(lease))
        try:
            done, _ = await asyncio.wait((work, heartbeat), return_when=asyncio.FIRST_COMPLETED)
            if heartbeat in done:
                heartbeat.result()
            try:
                outcome = work.result()
            except TaskCancelledError:
                outcome = RunOutcome(status="cancelled", payload={})
            except StaleFenceError:
                raise
            except Exception:
                outcome = RunOutcome(status="failed", payload={"code": "EXECUTOR_FAILED"})
            try:
                ctx.finalize(outcome)
            except InvalidStateTransitionError:
                ctx.finalize(RunOutcome(status="failed", payload={"code": "INVALID_OUTCOME"}))
        except StaleFenceError:
            # Another claim or a human response owns the continuation.
            pass
        finally:
            ctx.close()
            work.cancel()
            heartbeat.cancel()
            await asyncio.gather(work, heartbeat, return_exceptions=True)

    async def run_once(self) -> bool:
        async with self._slots:
            run = await asyncio.to_thread(
                self.store.claim_next_run,
                self.owner_id,
                self._lease_seconds,
                tuple(self._executors),
            )
            if run is None:
                return False
            await self._execute(run)
            return True

    async def serve_forever(self, stop: asyncio.Event | None = None) -> None:
        stop = stop or asyncio.Event()

        async def pause(seconds: float) -> None:
            with suppress(TimeoutError):
                await asyncio.wait_for(stop.wait(), seconds)

        async def worker() -> None:
            while not stop.is_set():
                if not await self.run_once():
                    await pause(self._poll_seconds)

        async def recover() -> None:
            while not stop.is_set():
                await asyncio.to_thread(self.store.recover_expired_leases, self.store.clock())
                await pause(self._recovery_seconds)

        async with asyncio.TaskGroup() as group:
            group.create_task(recover())
            for _ in range(self._limit):
                group.create_task(worker())
