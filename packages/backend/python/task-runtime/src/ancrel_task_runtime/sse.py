"""Framework-independent SSE response body, encoded as UTF-8 by the HTTP host."""

import asyncio
import json
from collections.abc import AsyncIterator, Callable
from contextlib import suppress
from datetime import UTC, datetime

from .models import TaskEvent
from .ports import EventLog, EventNotifier
from .sqlite_store import TERMINAL, utcnow


def frame(event: TaskEvent) -> str:
    data = json.dumps(
        event.model_dump(mode="json"), ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return f"id: {event.seq}\nevent: {event.type}\ndata: {data}\n\n"


async def stream_task_events(
    log: EventLog,
    task_id: str,
    notifier: EventNotifier | None = None,
    *,
    after_seq: int = 0,
    last_event_id: str | int | None = None,
    heartbeat_seconds: float = 15,
    poll_seconds: float = 1,
    page_size: int = 200,
    clock: Callable[[], datetime] = utcnow,
) -> AsyncIterator[str]:
    if min(heartbeat_seconds, poll_seconds, page_size) <= 0:
        raise ValueError("Polling, heartbeat and page size must be positive")
    cursor = max(0, after_seq, int(last_event_id or 0))
    wake = asyncio.Event()

    async def listen() -> None:
        if notifier is not None:
            async for _ in notifier.subscribe(task_id):
                wake.set()

    listener = asyncio.create_task(listen())
    loop = asyncio.get_running_loop()
    heartbeat_at = loop.time() + heartbeat_seconds
    try:
        while True:
            wake.clear()
            events = await asyncio.to_thread(log.list_events, task_id, cursor, page_size)
            for event in events:
                cursor = event.seq
                yield frame(event)
                if event.type == "terminal":
                    return
            if events:
                heartbeat_at = loop.time() + heartbeat_seconds
                continue
            head = await asyncio.to_thread(log.get_task_head, task_id)
            if head.last_event_seq > cursor:
                continue
            if head.status in TERMINAL:
                return
            remaining = heartbeat_at - loop.time()
            if remaining <= 0:
                ts = clock().astimezone(UTC).isoformat().replace("+00:00", "Z")
                yield f'event: heartbeat\ndata: {{"ts":"{ts}"}}\n\n'
                heartbeat_at = loop.time() + heartbeat_seconds
                continue
            with suppress(TimeoutError):
                await asyncio.wait_for(wake.wait(), min(poll_seconds, remaining))
    finally:
        listener.cancel()
        # Notifier failures only affect latency. The durable log remains available.
        await asyncio.gather(listener, return_exceptions=True)
