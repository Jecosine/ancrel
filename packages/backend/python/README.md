# Python backend workspace

Use Python 3.12 and uv from this directory. All three editable distributions share one lockfile.

```sh
uv sync --locked
uv run python --version
uv run ruff check .
uv run mypy task-runtime/src rsi-kernel/src rsi-studio-template/src
uv run python -B -m pytest
```

| Distribution | Public contracts |
| --- | --- |
| `ancrel-task-runtime` | Task and run records, fenced transitions, interventions, idempotency receipts, durable event log and wakeup protocols. |
| `ancrel-rsi-kernel` | Ontology revisions, drafts, evaluation, preview and writeback records. The `ports` package defines the host adapter, executor, gateway, sandbox and secret boundaries. |
| `ancrel-rsi-studio-template` | Reference host package. Phase 1 supplies the adapters, HTTP service and `ancrel-prompt-studio` command implementation. |

### Single-Node Durable Profile

The profile targets a single host with SQLite WAL and a local artifact volume. Competing workers claim a lease with an increasing fence. Each state transition, durable event and applicable idempotency receipt commits in one transaction. A reader resumes from the durable event sequence after a missed notification. Conditional external writes use a persistent journal so recovery can compare target digests after process failure.

The deployment shares a host and disk failure domain. Multi-node availability requires separate worker and database failover tests, object-store recovery evidence and measured latency distributions.

### Consuming the contracts

Python types live in each SDK's `models`, `ports` and `errors` modules. CLI envelopes use camel case at the top level. RSI records use snake case. The ontology, task, evaluation and release schemas each validate a single record. To select a specific record, use its named schema definition. The interoperability vectors pair those records with their observable behavior. [Wire schemas and golden vectors](../../../schemas/)

The three members, dependencies, shared schemas and public contract modules freeze together. Changes to these files go through the shared contract owner. Native export manifests identify the distribution, version, entrypoint, contract reference and test command for catalog publication.
