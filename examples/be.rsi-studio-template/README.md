# Prompt Studio

Run a synthetic support-summary review from draft through file publication. The initial template omits the next action. Six incremental cases detect that omission. Four scope guards and two historical guards check shorter summaries, accented text, and punctuation.

## Run the host

From the repository root:

```sh
cd packages/backend/python
uv sync --locked
export PROMPT_STUDIO_WORKSPACE="$(mktemp -d)"
uv run ancrel-prompt-studio serve
```

The API listens on `127.0.0.1:8765`. Open `/docs` for the OpenAPI contract. In a second shell, run the complete review with the installed CLI and jq:

```sh
cd packages/backend/python
uv run sh ../../../examples/be.rsi-studio-template/walkthrough.sh
```

The walkthrough acts as both participants and publishes one synthetic file inside the selected workspace. See [expected output](expected.md) and the [agent workflow](SKILL.md).

## Open the console

From `examples/be.rsi-studio-template/console`, run `./install.sh` in a checkout with root dependencies installed via `pnpm install --frozen-lockfile`. The script builds and packs the four frontend packages and installs their tarballs locally. Run `pnpm dev` and open the printed local URL. Vite proxies `/api` to the loopback host. The console submits the same HTTP commands as the CLI and follows task events over SSE.

## Verify this phase

From `packages/backend/python`, run `uv run pytest rsi-studio-template/tests`. For strict type checks against the frozen sibling sources, run `MYPYPATH=task-runtime/src:rsi-kernel/src uv run mypy rsi-studio-template/src`. This checkout predates the sibling distributions' typing markers.

The FastAPI factory accepts `store`, `event_log`, `notifier`, and an optional `handler`. A trusted runtime can pass the same handler to `ScopedMCP(handler, binding)` and dispatch embedded MCP `tools/list` and `tools/call` requests. The binding supplies the scope, actor and allowed tools.

## State, identity and capabilities

The Phase 1a host identifies itself as `volatile` at `/api/v1/health`. Drafts, receipts, questions, evidence and approvals live for the current process. Published bytes survive in `$PROMPT_STUDIO_WORKSPACE/prompts/support-summary.yaml`, defaulting to `.prompt-studio/prompts/support-summary.yaml` relative to the server working directory. Use a fresh workspace for each demonstration. Restarting the process starts a new review history. The default policy is strict. Inject `PromptApprovalPolicy("allow_unverified_with_ack")` to exercise explicit acknowledgment.

The **Single-Node Durable Profile** targets one host, a local SQLite WAL database and local artifacts. Process recovery requires persisted leases, event cursors and writeback reconciliation. A machine or volume failure affects all three planes. The Phase 1b factory will supply that runtime and kernel through `create_app`. Phase 1a demonstrates the API in one process and cannot establish crash recovery or multi-host availability.

`X-Actor` is a trusted loopback caller assertion. A local human selects `reviewer` to answer a question, authorize a write or roll it back. Treat the host and Vite proxy as private to one trusted workstation. A shared deployment must authenticate principals before assigning capabilities. In-process tools receive a host-supplied scope and capability binding.

The offline agent needs no API keys. It renders templates in-process with one active command, starts zero subprocesses, and makes no model calls. The sandbox declares unrestricted network policy, no OS isolation, and no enforced CPU, memory or output quota. Requests to launch processes fail closed. Conditional writeback takes a directory lock for cooperating writers, checks the target digest, flushes the staged bytes, replaces the target, and syncs the directory. Uncoordinated external writers must honor the same lock to serialize concurrent changes.
