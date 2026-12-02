# Expected output

Run `uv run --project packages/backend/python python examples/be.task-runtime/demo.py` from the repository root. The script creates a temporary database.

```text
submit queued
claim running fence 1
heartbeat True
resume id: 3 event: progress
resume id: 4 event: terminal
original receipt True queued
```

The reconnect delivers both committed events after cursor 2. Submitting the original request again returns the initial queued receipt, even though the task has finished.
