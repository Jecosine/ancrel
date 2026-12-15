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

## Experiment host

The L2 adapter in `ancrel_rsi_studio_template.adapters.evolution` evaluates prompt bundles against 36 synthetic development cases. Each case supplies structured fields and an independently stored expected summary. Exact match preserves punctuation, language and the full text. A template can declare `clean_topic` to trim whitespace and Markdown fences and supply “Untitled” for missing topics. It can declare `resolved_status` to prefer a confirmed status and supply “Unknown” for missing status. Development feedback includes miss counts by scenario and a bounded example.

The default durable host registers `LiveExperiments` with the task runner. Run `experiment run --no-wait` to enqueue a search and follow its task events. Run `experiment compare --seed 42 --max-generations 6 --max-evaluations 6 --idempotency-key blind-001` for the measured four-arm benchmark. Read the results and confidence intervals in the [Prompt Studio blind benchmark report](https://github.com/Jecosine/ancrel/blob/main/research/experiments/prompt-studio-l2-blind-test.md).

The development evaluator and the sealed child process both use `SummaryCase.score(template)`. In a checkout, a trusted child stages the example’s sealed cases into a temporary read-only window. For a wheel installation, provision `cases.jsonl` and `window.json` from this example in a separate directory, make both files read-only (0444) and the directory read-only (0555), and set `PROMPT_STUDIO_SEALED_DIR` on the host. The judge requires these modes and verifies the window identifier. For OS-level access separation, deploy the window under a private parent accessible to the judge account, and supply its launcher as `judge_prefix` to `create_app`. Grant the judge read access to frozen candidate files and the installed scorer. The loopback demo runs both processes under the current account.

The default provider is deterministic and local. A host can pass an `OpenAICompatibleProvider` through `create_app(model_provider=provider)`. Set its credential-free `base_url`, pinned `model_name`, input and output USD prices per million tokens, and a persistent `receipt_path`. Supply a `SecretProvider` whose `resolve(api_key_ref)` returns a `SecretStr` from the host’s secret store. Arm budgets and the sealed scorer stay the same. To review a winner, submit the frozen bundle through the existing draft, evaluation and human approval workflow.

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

### Configure a model

GET `/api/v1/providers/strategy` returns the host lock and runnable choices. When
`create_app(model_provider=...)` fixes the strategy, the console displays that
provider and model and omits `bindings` from both run and compare. In configurable
mode, a model can appear in a catalog without permission to run it.

The local console uses an offline strategy by default. Open **Manage providers** to inspect
the binding or replace the gateway key. The server keeps keys only in process memory.
Restarting clears the key and invalidates queued gateway work. Run this demonstration on
a trusted loopback interface with a single user. The actor header is a demo convention.

For a paid OpenAI-compatible chat gateway, set the following operator values before
starting the host. Use an approved public HTTPS API base, one exact model ID and your
contracted input and output prices. The console can test the catalog without generating
text. A reachable catalog does not verify the key. Running or comparing strategies can
spend the experiment budget. All four comparison arms share the same model.

- `PROMPT_STUDIO_GATEWAY_URL` and `PROMPT_STUDIO_GATEWAY_MODEL`
- `PROMPT_STUDIO_INPUT_USD_PER_MILLION` and `PROMPT_STUDIO_OUTPUT_USD_PER_MILLION`

The provider API accepts public records from the model provider schema. Use GET
/api/v1/providers for public settings, PUT /api/v1/providers/{id} for a write envelope
with config, action (keep, replace or clear) and a key only for replace. POST probe or
models under a saved ID, or omit the ID and send a transient write envelope.
