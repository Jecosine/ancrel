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

## Verify the integration

From `packages/backend/python`, run `uv run pytest` for the runtime, kernel, Studio and Python wire-vector suites. The Studio tests include two socket-level host restarts, an expired lease, and process termination immediately after file replacement. From the console directory, `pnpm test:sse` interrupts two live event responses and checks that the client replays each event exactly once.

## State and recovery

The default **Single-Node Durable Profile** stores its state under `$PROMPT_STUDIO_WORKSPACE/data`. The default workspace is `.prompt-studio` relative to the host working directory.

| Path under the workspace | Contents |
| --- | --- |
| `data/tasks.sqlite3` | Task inputs, runs, fenced leases, events, questions and operation receipts |
| `data/kernel.sqlite3` | Revisions, evaluations' preview bindings, decisions, command receipts, approvals, writeback journal and audit records |
| `data/artifacts/` and `data/drafts/` | Immutable content and managed draft files |
| `prompts/support-summary.yaml` | The published external file |

Restart with the same workspace to resume parked questions and recover expired leases. The startup reconciler compares unfinished writes to the observed target. A matching post-image completes the release. A third digest holds the conflict and preserves the external edit. Inspect the record with `ancrel-prompt-studio release status PREVIEW`. Both SQLite databases use WAL on local storage. The databases, artifacts and target share the host and volume failure domain.

## Identity and execution

`X-Actor` identifies a caller trusted on the loopback interface. A local human selects `reviewer` to answer a question, publish, or roll back. Shared deployments must authenticate principals before deriving capabilities. Embedded MCP tools receive a host-supplied scope and capability binding. The offline agent obtains an expiring single-use grant for its domain tool.

The default policy requires verified evidence. An injected `PromptApprovalPolicy("allow_unverified_with_ack")` permits an explicitly acknowledged unverified preview. The approval records the reviewer and policy version. Internal rollback appends a new revision referencing the prior content. External revert checks the published digest and restores the original workspace bytes or original file absence.

The evaluator runs a fixed Python renderer with a pinned artifact, a 20-second deadline, one subprocess slot and a 64 KiB combined output limit. The POSIX runner creates a temporary working directory and process group. Network access is unrestricted. OS isolation and CPU and memory quotas are unavailable. Incompatible requirements return HTTP 503. Cooperating target writers serialize on the workspace directory lock.

`create_app` accepts a clock, commit adapter, worker hook, store, event log, notifier and command handler for integration and fault testing. Inject secret literals through `secrets` to redact command output, audit fields and task events.
