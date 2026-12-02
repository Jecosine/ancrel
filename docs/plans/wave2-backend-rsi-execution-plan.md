# Wave-2 后端与 RSI 模板执行计划（v0.3.0 / Wave 2a）

| 字段 | 值 |
|---|---|
| 状态 | **Proposed** · 等待 Owner 批准 RFC-0002 §6 D1–D6 后解锁执行 |
| 架构权威 | [`docs/rfcs/0002-ancrel-backend-and-rsi-template.md`](../rfcs/0002-ancrel-backend-and-rsi-template.md)（下称 **RFC-0002**）；与 RFC-0001 共同构成全仓约束 |
| 决策简报 | [`research/rfc-0002-decision-brief.md`](../../research/rfc-0002-decision-brief.md) |
| 输入证据 | [`research/rule-studio-backend-and-rsi-audit.md`](../../research/rule-studio-backend-and-rsi-audit.md)（Ancrel 提交 `977a758`，简称 **[B]**） |
| 源仓锚点 | `/Users/jecosine/Projects/jws/rule-studio` @ **`cf2c47642e0bffc8fc52cf955dc34150a9cfa69e`**（下文简称 **`$SRC_SHA`**，严格只读） |
| 读者 | OB（Stage 3 分派 Astra 6.2 并行 worker）；Stage 4 独立 Astra 6.2 验收评审 |

---

## 0. 全局规则（每个 Worker 必读）

### 0.1 源仓只读访问协议（RFC-0001 I1 + RFC-0002 I12）

唯一允许的源仓读取方式——按固定 `$SRC_SHA` 只读提取对象，永不触碰工作树或运行源仓命令：

```sh
SRC=/Users/jecosine/Projects/jws/rule-studio
SRC_SHA=cf2c47642e0bffc8fc52cf955dc34150a9cfa69e
git -C "$SRC" show "$SRC_SHA:backend/app/task_runner.py" | sed -n '60,310p'
```

- **严禁**：在 `/Users/jecosine/Projects/jws/rule-studio` 内执行 `checkout`、`switch`、`stash`、`commit`、`uv`、`pytest`、写入任何文件或创建符号链接。
- **出处规范**：
  - `be.task-runtime` 与 `be.rsi-kernel`：`provenance.mode = "extracted"`、`origin = "rule-studio"`、`commit = "cf2c47642e0bffc8fc52cf955dc34150a9cfa69e"`、`rights = "org-internal; approved-by=owner; ref=item-27"`。
  - `be.rsi-studio-template`：`provenance.mode = "original"`、`origin = "ancrel"`、`references[]` 指向 `$SRC_SHA` 对应设计文档与 CLI/Skill 约定；100% 合成 Prompt Studio 内容，零 Rule Studio 业务数据与领域词。

### 0.2 分支、集成分支与零冲突所有权纪律

- 集成分支：**`wave2a`**（从包含 RFC-0002 的 `main` 切出）；每个 worker 在独立 worktree/分支 **`w2a/<worker-id>`** 工作，合入 `wave2a`。
- Phase 0（`W2-0`）将 §2 的严格所有权映射写入 `tooling/lint/ownership/ownership.json`；每个 worker 提 PR 前必须通过 `pnpm check:ownership <worker-id> --base origin/wave2a`，越界即失败。
- **共享清单与锁文件规则**：`packages/backend/python/pyproject.toml`、`uv.lock`、各成员 `pyproject.toml`、冻结的 Python `models.py`/`ports.py`/`errors.py` 以及 `schemas/*.v1.json` 均由 `W2-0` 在 Phase 0 一次性写全并冻结。Phase 1 并行 worker 如确需增补依赖或修契约，必须向 OB 提请由单一 owner 串行更新并统一重算 `uv.lock` / `pnpm-lock.yaml`（锁文件由 OB 合并时统一生成）。

### 0.3 锁定工具链

- **JS / TS / Docs**：Node **`22.22.0`**（`.nvmrc`）· pnpm **`9.15.0`**（`packageManager`）· Turborepo · Next.js 静态导出 · Playwright · Vitest · Ajv 2020-12。
- **Python Backend**：Python **`3.12`**（`packages/backend/python/.python-version`）· **`uv`** workspace（`uv sync --locked`）· Hatchling · Pydantic v2 · FastAPI + Uvicorn + HTTPX · `ruff` · `mypy --strict` · `pytest` + `pytest-asyncio`。
- **绝对边界（RFC-0001 I2）**：`packages/backend/python/**` 内不得包含任何前端源码或 `@ancrel/*` 导入；Prompt Studio 的 Ancrel 前端参考控制台必须放在 `examples/be.rsi-studio-template/console/`，仅通过 HTTP + SSE 与 Python 宿主通信。

### 0.4 每个 PR 的完成定义（DoD）

1. `pnpm check:ownership <worker-id> --base origin/wave2a` 退出码 `0`；
2. 所属语言工具链检查全绿（Python: `uv run ruff check` + `uv run mypy` + `uv run pytest`；TS/Docs: `pnpm lint` + `pnpm typecheck` + `pnpm test`）；
3. 零源码/领域词泄漏：`git grep -nE 'rule-studio|rule_studio_|/Users/|reflux|infringement|trademark' -- packages/backend schemas examples/be.*` 退出码 `1`（零匹配）；
4. 所有新增 `catalog/items/be.*.json` 通过 `catalog-descriptor.v1.json` 校验且无 `PENDING` 权利占位。

---

## 1. 阶段总览与并行 DAG

```mermaid
flowchart LR
    P0["Phase 0 · W2-0\n契约/Schema/uv骨架/Catalog解锁\n(单 worker)"]
    W1["Phase 1 · W2-1\nbe.task-runtime\n(SQLite WAL + Runner + SSE)"]
    W2["Phase 1 · W2-2\nbe.rsi-kernel\n(4 SPI + Draft/Eval/HITL/Journal)"]
    W3["Phase 1 · W2-3\nbe.rsi-studio-template\n(Prompt Studio + CLI + FE Console)"]
    INT["Phase 1b · W2-3 联调收口\n合并 W2-1+W2-2 后跑真实全环集成测试"]
    P2["Phase 2 · W2-4\nDocs /docs/backend/[slug]\nExport + 黄金向量 + CI"]
    P3["Phase 3 · Stage 4\n独立 Astra 6.2 验收\nF1–F8 故障注入 + 32 FE 零退化"]

    P0 --> W1
    P0 --> W2
    P0 --> W3
    W1 --> INT
    W2 --> INT
    W3 --> INT
    INT --> P2
    P2 --> P3
```

### v0.3.0 目录条目总览（新增 3 个 `be.*` + 保留 32 个 `fe.*` = 35 个公开条目）

| Item ID | Kind | Layer / Language | Package / Distribution | Provenance | Owner Worker |
|---|---|---|---|---|---|
| `be.task-runtime` | `library` | `backend` / `python` | `pypi: ancrel-task-runtime` (`ancrel_task_runtime`) | `extracted` (`ref=item-27`, `$SRC_SHA`) | `W2-1` |
| `be.rsi-kernel` | `library` | `backend` / `python` | `pypi: ancrel-rsi-kernel` (`ancrel_rsi_kernel`) | `extracted` (`ref=item-27`, `$SRC_SHA`) | `W2-2` |
| `be.rsi-studio-template` | `service-template` | `backend` / `python` | `pypi: ancrel-rsi-studio-template` (`ancrel_rsi_studio_template`) | `original` + `references[]` (`$SRC_SHA`) | `W2-3` |
| `fe.*`（32 个既有条目） | 保持 v0.2.0 | `frontend` / `typescript` | `@ancrel/{tokens,ui,workspace,client-core}` | 保持不变 | 零改动（Stage 4 回归必过） |

---

## 2. 严格文件所有权映射表（Zero Merge Conflicts）

以下映射将在 Phase 0 直接写入 `tooling/lint/ownership/ownership.json`。Phase 1 三个并行 worker（`W2-1`、`W2-2`、`W2-3`）拥有路径**完全互斥**，确保零合并冲突。

```json
{
  "W2-0": [
    "schemas/{cli-envelope,rsi-task,rsi-ontology,rsi-eval,rsi-release}.v1.json",
    "schemas/golden-vectors/rsi-v1/**",
    "packages/backend/python/{pyproject.toml,uv.lock,.python-version,README.md}",
    "packages/backend/python/task-runtime/{pyproject.toml,src/ancrel_task_runtime/{__init__,models,ports,errors}.py}",
    "packages/backend/python/rsi-kernel/{pyproject.toml,src/ancrel_rsi_kernel/{__init__,models,errors}.py,src/ancrel_rsi_kernel/ports/**}",
    "packages/backend/python/rsi-studio-template/{pyproject.toml,src/ancrel_rsi_studio_template/__init__.py}",
    "tooling/catalog/src/{schemas,model,adapters/backend,publish/files,verify/checks}.ts",
    "tooling/catalog/test/**",
    "tooling/lint/ownership/ownership.json",
    "content/adr/{0007-rsi-wire-protocol-and-cli-envelope,0008-single-node-durable-profile-and-ha-gate,0009-catalog-backend-unlock-and-template-distribution}.md"
  ],
  "W2-1": [
    "packages/backend/python/task-runtime/**",
    "!packages/backend/python/task-runtime/pyproject.toml",
    "!packages/backend/python/task-runtime/src/ancrel_task_runtime/{models,ports,errors}.py",
    "catalog/items/be.task-runtime.json",
    "content/backend/task-runtime.mdx",
    "examples/be.task-runtime/**"
  ],
  "W2-2": [
    "packages/backend/python/rsi-kernel/**",
    "!packages/backend/python/rsi-kernel/pyproject.toml",
    "!packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/{models,errors}.py",
    "!packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/**",
    "catalog/items/be.rsi-kernel.json",
    "content/backend/rsi-kernel.mdx",
    "examples/be.rsi-kernel/**"
  ],
  "W2-3": [
    "packages/backend/python/rsi-studio-template/**",
    "!packages/backend/python/rsi-studio-template/pyproject.toml",
    "catalog/items/be.rsi-studio-template.json",
    "content/backend/rsi-studio-template.mdx",
    "examples/be.rsi-studio-template/**"
  ],
  "W2-4": [
    "apps/docs/**",
    "content/rfc/0002-backend-and-rsi-template.mdx",
    "content/index.mdx",
    "skills/ancrel/SKILL.md",
    "tooling/catalog/src/{publish,project,verify}/**",
    "tooling/lint/leak/scan.mjs",
    "examples/consumers/**",
    ".github/workflows/ci.yml",
    "packages/backend/python/*/ancrel.export.json"
  ]
}
```

> **并行安全机制说明**：`W2-0` 在 Phase 0 冻结 `ancrel_task_runtime/{models,ports,errors}.py` 与 `ancrel_rsi_kernel/{models,errors}.py` + `ports/**`，因此：
> - `W2-1`、`W2-2`、`W2-3` 可在 Phase 0 合并后**同时启动**；
> - `W2-2` 针对冻结的 `TaskStore`/`EventLog`/`EventNotifier` 协议编写内核与内存桩单测；
> - `W2-3` 同步编写 Prompt Studio 4 组领域适配器、FastAPI 路由、`ancrel-prompt-studio` CLI（`ancrel.cli.v1`）、`SKILL.md` 及位于 `examples/be.rsi-studio-template/console/` 的 Ancrel 前端参考控制台；
> - 待 `W2-1` 与 `W2-2` 合入 `wave2a` 后，`W2-3` rebase `wave2a` 并执行 **Phase 1b 真实内核+SQLite 端到端集成测试**（含全部 F1–F8 预演），验证通过后合入 `wave2a`。

---

## 3. Phase 0 · 契约冻结、uv 工作区骨架与 Catalog `be.*` 解锁（`W2-0`，单 Worker）

### 3.1 交付清单

1. **5 份冻结 JSON Schema（Draft 2020-12）**：
   - `schemas/cli-envelope.v1.json`（`ancrel.cli.v1` 信封、退出码语义与 `error.code`/`next` 枚举）
   - `schemas/rsi-task.v1.json`（Task/Run/Event/Intervention/Receipt）
   - `schemas/rsi-ontology.v1.json`（Scope/ArtifactRef/OntologyRevision/Draft/UnifiedDiffPayload）
   - `schemas/rsi-eval.v1.json`（EvaluationSuite/Run/Verdict 四态/ApprovalPolicy）
   - `schemas/rsi-release.v1.json`（ReleasePreview/ApprovalRecord/WritebackJournalEntry/RollbackRequest）
2. **8 组跨语言黄金测试向量**（`schemas/golden-vectors/rsi-v1/01-*.json` … `08-*.json`），覆盖 CLI 成功/等待/冲突、任务事件流、SSE 断线游标、草稿 Diff、评估四态、写回日志与崩溃对账。
3. **Python `uv` 工作区骨架**（`packages/backend/python/`）：
   - `pyproject.toml`（`[tool.uv.workspace]` 成员：`task-runtime`, `rsi-kernel`, `rsi-studio-template`；统一 `ruff` 与 `mypy --strict` 配置）、`.python-version`（`3.12`）、锁定 `uv.lock`。
   - 冻结公共模型、异常与 Protocol 接口文件：`ancrel_task_runtime/{models,ports,errors}.py`、`ancrel_rsi_kernel/{models,errors}.py`、`ancrel_rsi_kernel/ports/{ontology,evidence,verbs,commit,runtime,sandbox,secrets}.py`。
   - 占位 `ancrel.export.json` 校验通过（供 `tooling/catalog` 单元测试使用；公开 descriptor 留待 Phase 1 各包落地）。
4. **Catalog `be.*` 管线解锁**（遵循 RFC-0002 §5.1–§5.2）：
   - `tooling/catalog/src/schemas.ts`：注册全部 5 份新 schema 并通过 `Ajv2020` 离线预编译。
   - `tooling/catalog/src/model.ts`：`contentPages()` 跳过 `content/backend`。
   - `tooling/catalog/src/adapters/backend.ts`：增加 `contractRef` 路径安全性与快照内存在性校验。
   - `tooling/catalog/src/publish/files.ts`：补齐 `.py`/`.sh`/`.yaml`/`.yml` 的严格 MIME 映射。
   - `tooling/catalog/src/verify/checks.ts`：移除 `ids.length === 32` 硬编码，改为基于非 unlisted descriptor 动态推导并保留 FE `>= 32` 下限、按 `layer` 分支校验 `docs/frontend` vs `docs/backend`、新增后端 `contractRef` GET 校验与 HTML ↔ raw/registry 双向链接校验；严格保留 `be.example-queue` 404 负例。
   - 补充 `tooling/catalog/test/` 单元测试覆盖 `service-template` 公开索引分支与 8 组黄金向量 JSON Schema 校验。
5. **工程治理**：更新 `tooling/lint/ownership/ownership.json` 并新增 `content/adr/0007`、`0008`、`0009`。

### 3.2 Phase 0 出口验收命令

```sh
pnpm check:ownership W2-0 --base origin/wave2a
pnpm --filter @ancrel/catalog test
pnpm lint && pnpm test && pnpm verify:release
(cd packages/backend/python && uv sync --locked && uv run ruff check . && uv run mypy task-runtime/src rsi-kernel/src rsi-studio-template/src)
```

---

## 4. Phase 1 · 三路并行实现（`W2-1` / `W2-2` / `W2-3`）

### 4.1 `W2-1` · `be.task-runtime`（`ancrel-task-runtime`）

- **目标**：交付生产级单机耐久任务运行时与游标事件流，满足 RFC-0002 **I1、I2、I3、I10、I12**。
- **核心交付**：
  - `sqlite_store.py`：显式 `migrate()`（建表含部分唯一索引 `CREATE UNIQUE INDEX idx_runs_single_active ON runs(task_id) WHERE status IN ('queued','running','waiting_input','cancelling')`）、`BEGIN IMMEDIATE` 事务、热路径零 DDL（单测用 SQLite `set_trace_callback` 断言 `list_events` 与 `claim_next_run` 零 DDL 语句）、`(scope_id, endpoint, idempotency_key)` 幂等回执与载荷摘要校验。
  - `runner.py` & `context.py`：可注册 `TaskExecutor` 的 `TaskRunner`（含 `max_concurrency` 并发上限、周期租约心跳、过期租约回收 `recover_expired_leases`）；`RunContext` 在每次状态更新/终结前强制 `assert_fence_in_tx`，拒绝过期 worker 提交。
  - `deltas.py`、`notifier.py`、`sse.py`：2 KiB / 250 ms 文本 delta 合并与非 delta 事件强制刷新屏障；`InProcessEventNotifier`；支持 `after_seq` / `Last-Event-ID` 的 SSE 帧生成器（心跳不带 `id:`，终态追平发 `terminal` 并关闭；模拟丢失唤醒通知时按 `seq` 回源补读）。
  - `export.py`：从 `pyproject.toml` 动态读取版本号生成 `ancrel.export.json`。
  - 目录元数据与示例：`catalog/items/be.task-runtime.json`（`mode: "extracted"`, `rights: "org-internal; approved-by=owner; ref=item-27"`）、`content/backend/task-runtime.mdx`、`examples/be.task-runtime/{demo.py,expected.md}`。
- **必过单测与故障测试**：竞争认领与单活动 run、旧 worker 租约过期提交被拒（F5 核心）、幂等重放与异载荷 409（F1 核心）、热路径零 DDL 断言、SSE 终态断线续传与丢通知补读（F4 核心）、干预超时不默认批准、黄金向量 `04`/`05` 校验。

### 4.2 `W2-2` · `be.rsi-kernel`（`ancrel-rsi-kernel`）

- **目标**：交付领域无关 RSI 内核、4 组领域 SPI、沙箱能力校验、HITL、统一命令处理器与崩溃可恢复写回日志，满足 RFC-0002 **I4、I5、I6、I7、I8、I9、I10、I12**。
- **核心交付**：
  - `artifacts.py`：不可变 `ArtifactStore`（同卷 staging 写入、fsync、SHA-256 校验后原子 rename、拒绝不完整产物设为基线）。
  - `drafts.py`：`DraftStore`（强制 `base_revision` CAS，缺省拒绝、并发返回 `RevisionConflictError`；本地目录映射时执行写前外部编辑摘要审计并记录 `external_modified`）。
  - `evaluation.py`：`EvalGate`（冻结输入指纹、分层与跨层去重统计、一等 `passed / failed / not_evaluated / untrusted` 四态裁决、`ApprovalPolicy` 版本化门槛评估）。
  - `sandbox.py`：`SubprocessSandboxRunner`（独立进程组、超时强杀进程组、输出字节上限、能力矩阵声明；请求能力超出声明时抛出 `SandboxCapabilityUnavailableError`）。
  - `hitl.py`：`QuestionDecisionEngine`（清晰区分 `question`、`runtime_permission`、`publish_approval` 三类决定，绑定对象版本、主体与期限）。
  - `preview.py` & `writeback.py`：`ReleasePreviewManager`（TTL、目标与候选摘要、评估摘要绑定；重复提交同一已成功预览重放回执；过期或变更返 409）+ `WritebackJournal` + `WritebackReconciler`（`INTENT -> APPLIED -> COMMITTED`，支持 `RECONCILED` 与第三方修改 `CONFLICT_HELD`；显式分离 `rollback_internal` 与 `revert_external`）。
  - `commands.py` & `agent.py` & `redaction.py`：统一 `CommandRouter`/`CommandHandler`（供 HTTP/CLI/MCP 共享鉴权、前置条件、幂等与审计）、`HostToolGateway`（会话级 capability token 校验）、`AgentExecutor` 未知交付对账契约、`StreamRedactor` 合成哨兵脱敏。
  - `export.py`、目录元数据与示例：`catalog/items/be.rsi-kernel.json`（`mode: "extracted"`, `rights: "org-internal; approved-by=owner; ref=item-27"`）、`content/backend/rsi-kernel.mdx`、`examples/be.rsi-kernel/{demo.py,expected.md}`。
- **必过单测与故障测试**：并发 `base_revision` 冲突（F3）、外部编辑审计（F8）、`not_evaluated`/`untrusted` 门禁（F7）、沙箱能力不足拒绝（F8）、过期预览 409（F2）、写回后/DB 提交前崩溃对账（F6，覆盖正常恢复与第三方改动 `CONFLICT_HELD`）、内部回滚 vs 外部撤回语义隔离、`delivery_unknown` 对账、合成哨兵零泄漏、黄金向量 `06`/`07`/`08` 校验。

### 4.3 `W2-3` · `be.rsi-studio-template`（Prompt Studio 参考宿主 + CLI + 前端参考控制台）

- **目标**：交付 100% 合成、可一键运行的 Prompt Studio 参考蓝图，端到端贯通三平面架构，证明新产品仅实现 4 组适配器即可获得完整 RSI 能力。
- **核心交付**：
  1. **4 组 Prompt Studio 适配器**（`packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/adapters/`）：
     - `PromptOntologyAdapter`（`system.md` + `variables.yaml` + `rubric.yaml` 校验、规范化与确定性 Unified Diff）
     - `PromptEvidenceEvaluator`（12 条合成样例分 3 层评估，支持 `passed` 与刻意触发 `not_evaluated` 两种运行配置）
     - `PromptDomainVerbs`（`prompt.inspect_rubric`、`prompt.synthesize_candidate` 等领域动词插件）
     - `WorkspaceFileCommitAdapter` + `PromptApprovalPolicy`（条件写回目标工作区 `prompts/support-summary.yaml`，校验前置 SHA-256、fsync + `os.replace`）
  2. **离线确定性 Agent 执行器与 FastAPI 宿主**（`app.py`, `offline_agent.py`）：
     - 完整 REST API + `GET /api/v1/tasks/{task_id}/events` SSE 游标流 + 嵌入式同信任域 MCP 网关均走统一 `CommandHandler`。
     - 零外部 API Key 即可跑通完整闭环（含 HITL 提问、预览、批准、写回与内外回滚）。
  3. **纯 HTTP Agent CLI + 配套 Skill**（`cli.py`, `skills/prompt-studio/SKILL.md`）：
     - 命令入口 `ancrel-prompt-studio`（`scope`, `draft`, `eval`, `intervention`, `release preview|publish|rollback`, `task events --follow`），全部严格输出 `ancrel.cli.v1` JSON 信封与 `0/1/2` 退出码。
     - 单测静态断言 `cli.py` 零 `sqlite3` 导入，且包内 `SKILL.md` 与 `examples/be.rsi-studio-template/SKILL.md` 逐字节一致。
  4. **Ancrel 前端参考控制台**（`examples/be.rsi-studio-template/console/`，独立于 `packages/backend/`）：
     - 消费打包后的 `@ancrel/tokens`、`@ancrel/ui`、`@ancrel/workspace`（`WorkspaceShell`, `DataTable`, `UnifiedDiffBlock`, `EventList`, `Transcript`, `ChatComposer`）与 `@ancrel/client-core`（`createHttpClient`, `subscribe`）。
     - 仅通过 HTTP + SSE 连接 `ancrel-prompt-studio serve`；附带 README 诚实列出 Single-Node Durable Profile 的故障域、数据目录、主体约定与沙箱能力。
  5. **目录元数据与文档**：`catalog/items/be.rsi-studio-template.json`（`kind: "service-template"`, `mode: "original"` + `references[]`）、`content/backend/rsi-studio-template.mdx`、`examples/be.rsi-studio-template/{walkthrough.sh,expected.md,SKILL.md}`。
- **Phase 1b 联调收口**：待 `W2-1` 与 `W2-2` 合并入 `wave2a` 后，`W2-3` rebase `wave2a`，运行真实 `SQLiteTaskStore` + `ancrel-rsi-kernel` + FastAPI + CLI + 前端控制台的端到端集成测试，校验黄金向量 `01`–`08` 全绿。

---

## 5. Phase 2 · 文档站、Export 管线、跨语言黄金向量与 CI 升级（`W2-4`）

待 Phase 1 全部合并至 `wave2a` 后启动 `W2-4`：

1. **文档站后端路由与组件升级**（`apps/docs/`）：
   - 新增 `apps/docs/app/docs/backend/[slug]/page.tsx`。
   - 更新 `DocsLayout.tsx`（导航加入 `backend` 分组）、`Inspector.tsx`（展示 `Language`、`Ecosystem`、`Entrypoint`、`Contract Ref`、`uv` 安装/运行复制块）、`DocumentPage.tsx`（后端契约与能力区块）、`Markdown.tsx`（后端 `<Include>` 渲染静态代码 + CLI/契约视图 + `Expected behavior`，禁止挂前端 `<LiveDemo>`）、`playground/page.tsx` 与 `playground/[id]/page.tsx`（仅枚举 `layer === 'frontend'`）。
   - 发布产品设计页 `content/rfc/0002-backend-and-rsi-template.mdx`，更新 `content/index.mdx` 概览与 `skills/ancrel/SKILL.md`（支持 `be.*` + `uv.lock` 发现）。
   - 更新 `apps/docs/e2e/docs.spec.ts`：去除硬编码 `32`，新增 `/docs/backend/*` 可读性（含无 JS）、`/docs/catalog/?layer=backend` 筛选与中英文检索后端条目的 Playwright 用例。
2. **原生 Export 生成与一致性校验**：
   - 运行 Python 导出脚本生成 3 个真实 `packages/backend/python/*/ancrel.export.json`，校验版本号与各 `pyproject.toml` 完全一致、`contractRef` 真实存在于快照中。
3. **跨语言黄金向量与前端控制台消费验证**（`examples/consumers/`）：
   - 新增 TS 黄金向量测试：使用 `Ajv2020` 与 `@ancrel/client-core`（`decodeSse` / `subscribe`）直接消费 `schemas/golden-vectors/rsi-v1/*`，验证与 Python 宿主线缆语义 100% 一致。
   - 在 `examples/consumers/agent-smoke/` 补充一条后端条目发现回放（`registry.json -> registry/be.rsi-studio-template.json -> raw/backend/rsi-studio-template.md -> schemas/cli-envelope.v1.json`）。
4. **泄漏扫描扩展与 CI 升级**：
   - 扩展 `tooling/lint/leak/scan.mjs`，覆盖 `packages/backend/python/**/dist/**`、`ancrel.export.json` 及 `.release/**`。
   - 升级 `.github/workflows/ci.yml`：将 `ANCREL_RELEASE` 升为 `'0.3.0'`，把占位 `backend-contract` 替换为真实 `backend-python`（Python 3.12 + `uv sync --locked` + `ruff` + `mypy` + `pytest` + export 生成与上传）与 `frontend-and-release` 汇总构建验证作业。

### Phase 2 出口验收命令

```sh
(cd packages/backend/python && uv sync --locked && uv run ruff check . && uv run mypy task-runtime/src rsi-kernel/src rsi-studio-template/src && uv run pytest)
ANCREL_RELEASE=0.3.0 pnpm lint
ANCREL_RELEASE=0.3.0 pnpm test
ANCREL_RELEASE=0.3.0 pnpm test:negative
ANCREL_RELEASE=0.3.0 pnpm build && pnpm typecheck && pnpm api:check && pnpm pack:all
ANCREL_RELEASE=0.3.0 pnpm registry:build && ANCREL_RELEASE=0.3.0 pnpm docs:build && ANCREL_RELEASE=0.3.0 pnpm verify:release
node tooling/lint/leak/scan.mjs
ANCREL_RELEASE=0.3.0 pnpm test:consumers && ANCREL_RELEASE=0.3.0 pnpm test:e2e && ANCREL_RELEASE=0.3.0 pnpm test:agent-replay
```

---

## 6. Phase 3 · Stage 4 独立 Astra 6.2 验收矩阵

Stage 4 必须由未参与编码的独立验收审查者执行，**全部条目逐项实测通过**方可签发 v0.3.0 Release。

### 6.1 必跑故障注入验收矩阵（F1–F8）

| 编号 | 故障/对抗场景 | 注入方法 | 预期可观测结果（必须全部满足） |
|---|---|---|---|
| **F1** | 重复幂等键（同载荷 / 异载荷） | 通过 CLI 与 HTTP 对同一写动词重复发送同一 `Idempotency-Key`：① 完全相同载荷；② 修改参数载荷 | ① 返回原回执且不产生第二个任务/版本；② 返回 HTTP `409` + CLI exit `1` + `error.code = "IDEMPOTENCY_MISMATCH"` |
| **F2** | 过期预览与已成功预览重放 | ① 创建 TTL=1s 预览，等待 2s 后提交 publish；② 对已成功发布的同一 `preview_id` 再次提交 publish | ① 返回 HTTP `409` + `error.code = "PREVIEW_EXPIRED"`，目标文件零写入；② 幂等返回原发布回执，不生成新版本 |
| **F3** | 并发 `base_revision` 保存 | 基于同一草稿 `revision=1` 并发提交两次更新（分别经 HTTP 与 MCP/CLI）；并测试省略 `base_revision` | 先到请求推进至 `revision=2`；后到请求返回 `409 REVISION_CONFLICT` 且不污染草稿；缺省 `base_revision` 直接被拒（`422/400`） |
| **F4** | SSE 在终态 `seq` 附近断线重连 | 启动长任务，客户端用 `@ancrel/client-core` `subscribe()` 在收到中间事件与终态事件前主动断开 TCP，携 `Last-Event-ID` 重连（并注入一次丢失 `EventNotifier` 唤醒） | 精准从 `last_seq + 1` 补帧，按 `(task_id, seq)` 零重复、零漏帧；终态追平后收到 `terminal` 并优雅关闭，不挂死 |
| **F5** | Worker 崩溃与租约过期 | Worker A 认领 `run_1`（`fence=1`, `lease=2s`）后冻结心跳 → 等待租约过期 → Worker B 回收并认领 `run_2`（`fence=2`）→ 解冻 Worker A 尝试提交事件与终态 | 存储层同时刻仅存在 1 个活动 run；Worker A 收到 `StaleFenceError` 写入被拒；Worker B 正常提交终态，事件序列严格连续 |
| **F6** | 外部写回后、DB 提交前崩溃 | 在 `CommitAdapter.apply_conditional` 成功替换目标文件之后、`WritebackJournal` 写入 `COMMITTED` 之前注入进程终止；分别在①目标未被外部改动、②目标被第三方二次改动 两种条件下重启运行 `WritebackReconciler` | ① 对账发现目标摘要等于 `post_target_digest`，自动补完发布状态并标为 `RECONCILED`；② 对账发现第三种摘要，标为 `CONFLICT_HELD` 且**完整保留第三方新改动** |
| **F7** | `not_evaluated` / `untrusted` 门禁 | 运行无评估能力或不确定率超标的合成评估器，尝试发布：① 默认策略未确认；② 策略允许时带 `ack_unverified=true`；③ 严格策略下即使带确认仍发布 | ① 阻断发布；② 允许发布并在 `ApprovalRecord` 永久记录 `unverified_acknowledged_by` 与策略版本；③ 严格策略硬拒绝；任何情况下 `verdict` 均不得伪装为 `passed` |
| **F8** | 沙箱能力不足 & 外部编辑审计 & 哨兵脱敏 | ① 请求当前环境无法强制的隔离能力；② 绕过工具直接修改磁盘草稿文件后再调用更新；③ 注入合成哨兵密钥触发错误与事件流 | ① 返回 `503 SANDBOX_CAPABILITY_UNAVAILABLE` 拒绝调度；② 审计检测 `external_modified` 阻断静默覆盖；③ 日志、SSE 事件、CLI 错误信封中合成哨兵出现次数为 `0` |

### 6.2 既有 32 个 FE 条目零退化与双读目录门禁

- [ ] **全部 32 个 v0.2.0 `fe.*` 条目零退化**：`registry.json` 包含全部 32 个 `fe.*` + 3 个 `be.*`（共 35 项）；`pnpm test:consumers`（Vite/TW3/React18 + Next/TW4/React19 tarball 消费）全绿；`pnpm api:check` 零意外漂移。
- [ ] **双读与负例门禁**：`be.example-queue` 在 `/` 与 `/v/0.3.0/` 均严格返回 HTTP `404`；全部 `schemas/*.v1.json`（含新增 5 份）字节一致且 MIME 为 `application/schema+json`；3 个 `docs/backend/<slug>/` 静态 HTML 含指向 `raw/backend/<slug>.md`、`registry/be.<slug>.json` 与 `contractRef` 的有效链接；无 JS 模式可读且 Axe 零 serious/critical 无障碍违例。
- [ ] **双构建确定性**：同一提交清缓存执行两次 `registry:build` + `docs:build` + `assemble`，`.release/site/**` 逐字节 SHA-256 完全一致。
- [ ] **跨语言黄金向量与控制台闭环**：Python `pytest` 与 TS `vitest` 消费同一份 `schemas/golden-vectors/rsi-v1/*` 全过；Prompt Studio 后端 + `ancrel-prompt-studio` CLI + `examples/be.rsi-studio-template/console/` 走通完整 `evidence -> draft -> eval -> diff -> preview -> approve -> writeback -> rollback` 闭环。
- [ ] **只读源仓与泄漏审计**：`git -C /Users/jecosine/Projects/jws/rule-studio status --short` 输出 0 字节；`node tooling/lint/leak/scan.mjs` 0 发现。
