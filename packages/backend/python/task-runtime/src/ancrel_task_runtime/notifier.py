"""Single-process fan-out. Each subscriber needs only the most recent hint."""

import asyncio
from collections import defaultdict
from collections.abc import AsyncIterator, Callable
from threading import Lock

from .ports import EventNotifier


def bind_publisher(
    notifier: EventNotifier,
    loop: asyncio.AbstractEventLoop | None = None,
) -> Callable[[str, int], None]:
    """Bind async transports to their host loop before SQLite writer threads start."""
    if isinstance(notifier, InProcessEventNotifier):
        return notifier.wake
    owner = loop if loop is not None else asyncio.get_running_loop()

    def wake(task_id: str, seq: int) -> None:
        publication = notifier.publish(task_id, seq)
        try:
            # Publication is advisory. Transport failures cannot undo a SQLite commit.
            asyncio.run_coroutine_threadsafe(publication, owner)
        except RuntimeError:
            publication.close()

    return wake


class InProcessEventNotifier:
    def __init__(self) -> None:
        self._lock = Lock()
        self._subscribers: dict[str, dict[asyncio.Queue[int], asyncio.AbstractEventLoop]] = (
            defaultdict(dict)
        )

    @staticmethod
    def _offer(queue: asyncio.Queue[int], seq: int) -> None:
        if queue.full():
            queue.get_nowait()
        queue.put_nowait(seq)

    def wake(self, task_id: str, seq: int) -> None:
        with self._lock:
            targets = tuple(self._subscribers.get(task_id, {}).items())
        for queue, loop in targets:
            try:
                loop.call_soon_threadsafe(self._offer, queue, seq)
            except RuntimeError:
                # A disconnected reader can close its loop concurrently with a writer.
                continue

    async def publish(self, task_id: str, seq: int) -> None:
        self.wake(task_id, seq)

    async def subscribe(self, task_id: str) -> AsyncIterator[int]:
        queue: asyncio.Queue[int] = asyncio.Queue(maxsize=1)
        with self._lock:
            self._subscribers[task_id][queue] = asyncio.get_running_loop()
        try:
            while True:
                yield await queue.get()
        finally:
            with self._lock:
                del self._subscribers[task_id][queue]
                if not self._subscribers[task_id]:
                    del self._subscribers[task_id]
