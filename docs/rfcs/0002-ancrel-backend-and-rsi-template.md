# RFC-0002 · Ancrel 后端基础设施抽取与组织级 RSI 系统架构模板（Wave 2 / v0.3.0）

| 字段 | 值 |
|---|---|
| 状态 | **Proposed** · 等待 Owner 批准 §6 D1–D6 |
| 作者 | Senior Systems Architect（Ancrel） |
| 日期 | 2026-12-02 |
| 关联 RFC | 延续 [`docs/rfcs/0001-ob-foundry-ecosystem.md`](./0001-ob-foundry-ecosystem.md)（RFC-0001 保持前端与双读目录权威；本 RFC 定义 Wave 2 后端多语言落地与 RSI 模板架构） |
| 执行计划 | [`docs/plans/wave2-backend-rsi-execution-plan.md`](../plans/wave2-backend-rsi-execution-plan.md) |
| 决策简报 | [`research/rfc-0002-decision-brief.md`](../../research/rfc-0002-decision-brief.md) |
| 输入证据 | [`research/rule-studio-backend-and-rsi-audit.md`](../../research/rule-studio-backend-and-rsi-audit.md)（Ancrel 提交 `977a758ea89a2d59597223b6d0c9053755589bd8`，下文简称 **[B]**） |
| 源仓锚点 | `/Users/jecosine/Projects/jws/rule-studio` @ **`cf2c47642e0bffc8fc52cf955dc34150a9cfa69e`**（严格只读） |
| 基线版本 | Ancrel v0.2.0（`a7312ca`，32 个已发布 `fe.*` 条目，双读文档站与 4 个前端包全绿） |

**一句话结论。** Ancrel Wave 2（v0.3.0）将 `rule-studio` 已验证的**“Agent 经 CLI/受限工具安全修改宿主本体”**工程闭环，抽象为领域无关的组织级 **RSI（Recursive Self-Improvement）系统架构模板**，同时打通 Ancrel 首个真实后端产品线与双读目录 `be.*` 发布链路：以 **线路契约优先（JSON Schema + OpenAPI + `ancrel.cli.v1` + SSE 游标协议）** 冻结跨语言边界，在 `packages/backend/python/`（Python 3.12 + `uv` workspace）交付 **`be.task-runtime`**（可恢复租约任务与持久事件流）、**`be.rsi-kernel`**（4 组领域适配器 SPI、草稿隔离、评估门禁、HITL 与崩溃可恢复写回日志）及 **`be.rsi-studio-template`**（100% 原创合成的 **Prompt Studio 参考宿主** + 配套 CLI/Skill + 位于 `examples/` 的 Ancrel 前端参考控制台）。默认交付 **Single-Node Durable Profile**，通过清晰存储/通知/密钥端口保留演进路径，多节点 HA 声明严格受 v0.4 故障切换与压测证据门禁约束。

---

## 1. 背景与宏观愿景：从 Rule Studio 到组织级 RSI 系统模板

### 1.1 为什么“Agent 经 CLI 安全修改宿主本体”是组织级架构范式

`rule-studio` 的静态源码审计（**[B] §2**）揭示了一个远超单一“业务规则优化工具”的通用工程范式：当组织把某个持续演进的核心业务资产（规则、提示词、安全策略、编排工作流、评估集、知识库）交给 AI Agent 辅助迭代时，真正的工程难点从来不是“让模型生成一段文本”，而是**如何让 Agent 在可观测、可隔离、可验证、可审批、可恢复的边界内安全地修改宿主系统本体**。

无论宿主业务是什么，这一闭环在结构上完全同构：

| 业务宿主（示例） | 可变本体（Ontology） | 证据输入（Evidence） | 沙箱评估（Evaluation） | 人审与写回（Approval & Commit） |
|---|---|---|---|---|
| **Prompt Studio**（v0.3.0 合成参考宿主） | Prompt 模板 + 变量 Schema + 评分细则 | 失败对话/提取 Bad Case | 合成数据集回放 + 回归保护集 | Diff 预览 → 人工批准 → 条件写回 YAML/版本库 |
| **Policy Studio** | 权限/风控/路由策略规则集 | 误杀/漏杀审计事件 | 历史决策重算 + 冲突/覆盖检测 | 策略影响面预览 → 审批 → 发布至策略注册表 |
| **Workflow Studio** | DAG 拓扑与节点参数 | 失败/超时执行轨迹 | 干跑合成 DAG + 依赖完整性校验 | 拓扑变更 Diff → 审批 → 切换活动工作流版本 |
| **Eval Studio** | 基准数据集 Manifest + 评分器 | 标注分歧与漂移样本 | 评分一致性复核 + 置信区间检定 | 指标口径变化说明 → 审批 → 锁定基准版本 |
| **Knowledge Base Studio** | 文档切片规则 + 检索配置 | 检索低分/幻觉问答 | 召回率/精度分层对比 + 护栏样本 | 索引配置 Diff → 审批 → 重建并切换别名 |

如果在每个新 Studio 中都从头复制 `rule-studio` 的 39,011 行后端代码，将会复现其在 **[B] §3** 中已暴露的结构性隐患：热路径隐式 DDL、进程内事件总线无法水平扩展、外部写回依赖 Python `ExitStack` 导致进程崩溃后与 DB 产生分歧、CLI 与 MCP 权限与幂等保证不对等，以及大量业务 DTO 侵入通用运行时。

Ancrel Wave 2 的目标不是搬运 `rule-studio`，而是**保留其经测试验证的行为不变量、修复其架构缺口，并将前端工作台（v0.2.0）+ Agent 控制面（`ancrel.cli.v1`）+ 后端 RSI 内核整合为一套可版本化、可验收、可装配的三平面系统模板**。

### 1.2 三平面端到端架构（Human Control Plane × Agent Control Plane × Backend RSI Kernel）

```mermaid
flowchart TB
    subgraph HCP["Human Control Plane · Ancrel Frontend v0.2.0 (Browser)"]
        UI["@ancrel/tokens + @ancrel/ui + @ancrel/workspace\n(WorkspaceShell · UnifiedDiffBlock · EventList · DataTable · Transcript · ChatComposer)"]
        CC["@ancrel/client-core\n(createHttpClient · subscribe · postStream · decodeSse)"]
        UI --> CC
    end

    subgraph ACP["Agent Control Plane · CLI & Scoped MCP"]
        EXT["External Agent\n(reads SKILL.md -> runs host CLI)"]
        CLI["Host CLI\n(ancrel.cli.v1 JSON envelope + exit 0/1/2)"]
        MCP["In-Trust Scoped MCP\n(HostToolGateway + session token)"]
        EXT --> CLI
    end

    subgraph WIRE["Wire Protocol Boundary · Polyglot Frozen Contracts"]
        HTTP["OpenAPI 3.1 REST + Idempotency-Key + If-Match + traceparent"]
        SSE["GET /api/v1/tasks/{id}/events\n(SSE Cursor / Last-Event-ID + Terminal Flush)"]
        SCH["schemas/cli-envelope.v1.json + schemas/rsi-*.v1.json\n+ Golden Vectors (Python & TS Verified)"]
    end

    subgraph HOST["Backend RSI Host · Python 3.12 + uv Workspace"]
        CMD["Unified Command Handler\n(Auth · Capability · Precondition · Idempotency · Audit)"]
        subgraph KERNEL["be.rsi-kernel (ancrel_rsi_kernel)"]
            DR["DraftStore + External Edit Audit"]
            EV["EvalGate (passed / failed / not_evaluated / untrusted)"]
            HITL["HITL Engine (Question / Permission / Approval)"]
            WB["Preview + Crash-Recoverable WritebackJournal & Reconciler"]
            SB["SandboxRunner (Capability-Declaring)"]
            AG["AgentExecutor Port + HostToolGateway Port"]
        end
        subgraph RT["be.task-runtime (ancrel_task_runtime)"]
            TR["TaskRunner (Lease · Heartbeat · Fence · Recovery)"]
            EL["Transactional TaskStore + EventLog + Delta Coalescer"]
            EN["EventNotifier Port (InProcess default / Redis v0.4+)"]
        end
        subgraph SPI["4 Domain Adapter Ports (Implemented per Studio)"]
            P1["OntologyAdapter"]
            P2["EvidenceAdapter & Evaluator"]
            P3["DomainVerbPlugin"]
            P4["CommitAdapter & ApprovalPolicy"]
        end
        CMD --> KERNEL
        KERNEL --> RT
        KERNEL --> SPI
    end

    subgraph STORE["Persistence & External Boundary (Single-Node Durable Default)"]
        DB[("SQLite WAL\n(BEGIN IMMEDIATE + Partial Unique Index)")]
        VOL[("Artifact Volume\n(Staging Rename + SHA-256)")]
        TGT[("Target Workspace\n(Conditional CAS Writeback)")]
    end

    CC --> HTTP
    CC --> SSE
    CLI --> HTTP
    CLI --> SSE
    MCP --> CMD
    HTTP --> CMD
    SSE --> EL
    RT --> DB
    KERNEL --> VOL
    P4 --> TGT
    WIRE -. "validates" .- CMD
```

关键边界原则（严格遵守 RFC-0001 I2 `Strict FE/BE Separation`）：
- `packages/frontend/**` 与 `packages/backend/**` **零源码导入、零构建依赖**；两者仅通过 `schemas/*.v1.json` 线路契约与黄金测试向量耦合。
- `be.rsi-studio-template` 的前端参考控制台放置在 `examples/be.rsi-studio-template/console/`（消费打包后的 `@ancrel/*`），而非 `packages/backend/` 内，确保 `.dependency-cruiser.cjs` 的 `no-fe-be-cross` 规则始终绿灯。

### 1.3 诚实工程边界：Single-Node Durable Profile vs Multi-Node HA Profile

吸取 **[B] §3 & §6** 的核心教训，本 RFC 严禁在缺乏基准与故障切换证据前宣称“高可用”或“高吞吐”。Ancrel 后端明确区分两种部署档案（Deployment Profile）：

| 维度 | Single-Node Durable Profile（**v0.3.0 默认交付**） | Multi-Node HA Profile（**v0.4+ 证据门禁解锁**） |
|---|---|---|
| 存储后端 | SQLite WAL（`BEGIN IMMEDIATE`、`busy_timeout=5000`）+ 本地文件产物卷（同卷原子 rename + SHA-256） | PostgreSQL（行锁/部分唯一索引/条件写）+ 对象存储（S3/GCS 不可变对象） |
| 跨实例事件通知 | `InProcessEventNotifier` + 持久 `EventLog` 回源补读 | `RedisEventNotifier` / PG `LISTEN-NOTIFY` + 持久 `EventLog` 回源补读 |
| 身份与密钥 | 本机受控主体（`X-Actor` + 会话级 capability token）；`SecretProvider` 抽象端口 | OIDC/mTLS 主体证明 + 租户 RBAC + KMS/Vault `SecretProvider` 与跨进程脱敏 |
| 并发与故障保证 | 单机多进程/多协程安全竞争、同任务单活动 run、进程崩溃后租约回收与写回对账 | 双节点 worker 故障切换、DB 主从切换、对象存储半完成对账、可复现 p95/p99 压测报告 |
| 升级成本 | 业务代码面向 `TaskStore` / `EventLog` / `ArtifactStore` / `EventNotifier` / `SecretProvider` 端口编程，升级 Profile **无需重写内核与领域适配器** | 通过 `schemas/backend-export.v1.json#properties/benchmarks` 附带原始测量数据后方可标称 HA |

**v0.3.0 明确不做（Non-Goals）**：
- 不修改、不迁移 `/Users/jecosine/Projects/jws/rule-studio` 源码或运行数据。
- 不在 v0.3.0 交付 Postgres / Redis / S3 HA 适配器、独立 KMS/Vault `be.secret-provider` 实现或 Go/TS/Rust 第二语言宿主（列入 Wave 2b / v0.4+）。
- 不将 `rule-studio` 的侵权分类、回流拉取、商标词表、统计/清洗预设或真实业务样本引入任何 `be.*` 包或参考模板。
- 不在 v0.3.0 交付独立 npm 包 `@ancrel/cli`（本次冻结 `ancrel.cli.v1` 契约并由 `be.rsi-studio-template` CLI 率先实现，独立目录 CLI 保持与该契约完全一致）。

---

## 2. 核心不变量（Hard Invariants I1–I12）

本节在继承 RFC-0001 I1–I7（只读源仓出处、严格 FE/BE 隔离、人机双读 SSOT、零领域泄漏、Dogfooding、Tailwind 无关、不可变快照）的基础上，定义 Wave 2 后端与 RSI 系统的 12 条强制不变量。每条不变量均直接对应 **[B] §2** 的可复用优势或 **[B] §3** 的已识别缺口，且必须在 Stage 4 验收中以自动化测试或故障注入证明。

| # | 不变量 | 可测试的工程语义 | 解决的审计问题 | 强制验证点 |
|---|---|---|---|---|
| **I1** | **Single Active Run & Monotonic Lease Fence** | 同一 `task_id` 在存储层通过部分唯一索引约束至多存在一个处于 `queued / running / waiting_input / cancelling` 状态的 `run`。每次认领原子递增整数 `fence_token` 并设置 `lease_expires_at`；旧 worker 持过期 `fence_token` 执行任何心跳、事件写入、产物绑定或终态提交时，事务必须失败并抛出 `StaleFenceError`。 | 保留 `task_runner.py` 竞争安全基线 | F5 故障注入：停止心跳 → 租约过期由新 worker 认领 → 旧 worker 复活提交被拒 |
| **I2** | **Transactional State + Event Seq + Idempotency Receipt (Zero Hot-Path DDL)** | 任务状态变更、`(task_id, seq)` 事件追加（`task.last_event_seq` 单调递增）与 `(scope, endpoint, idempotency_key)` 幂等回执必须在同一数据库事务内原子提交。相同幂等键 + 相同请求摘要重放原回执；相同键 + 不同摘要必返 `409 IDEMPOTENCY_MISMATCH`。表结构迁移仅在启动期 `store.migrate()` 显式运行，读/写热路径**严禁**执行 DDL、schema 探测或 seed。 | 修复 **[B] §3 #1**（每次 `list_task_events` 触发 `ensure_initialized`）与 #4 | 单测断言热路径 SQL 日志零 `CREATE/ALTER/PRAGMA user_version`；F1 幂等重放与冲突测试 |
| **I3** | **Cursor-Resumable SSE & Pluggable EventNotifier** | 持久化 `EventLog` 是事件唯一事实源。`GET /api/v1/tasks/{task_id}/events` 取 `?after_seq` 与 `Last-Event-ID` 较大值，按 `seq` 严格升序输出 `id / event / data`；非 delta 事件先刷空文本合并窗口；任务进入终态且全部事件追平后服务端发送 `terminal` 帧并关闭流。`EventNotifier` 仅作低延迟唤醒提示，通知丢失时按 `seq` 回源补读。 | 修复 **[B] §3 #2**（进程内 `TaskEventBus` 耦合与轮询盲区） | F4 断线重连测试 + 模拟丢失唤醒通知回源补帧测试 + `@ancrel/client-core` `subscribe()` 联调 |
| **I4** | **Draft Isolation, Mandatory `base_revision` CAS & External Edit Audit** | 草稿保存与试跑永不修改 `accepted_revision`；所有草稿更新与采纳动词强制携带 `base_revision`（或 `If-Match` 摘要），禁止缺省覆盖，并发冲突返回 `409 REVISION_CONFLICT`。当草稿映射到本地目录时，写前执行磁盘内容摘要审计，捕获绕过工具的外部编辑并显式记录冲突或要求人工确认。 | 修复 **[B] §3 #4**（`if_base` 可省略导致乐观锁不一致）并保留 `preset_drafts` 审计优势 | F3 并发保存冲突测试 + F8 外部修改草稿目录审计测试 |
| **I5** | **First-Class `not_evaluated` & `untrusted` Verdicts** | 评估成绩单必须显式区分 `passed`、`failed`、`not_evaluated`、`untrusted` 四态，记录输入指纹、分层覆盖率与 `violations[]`。缺失评估、模拟器无能力覆盖或统计不确定性超标时**严禁**折算为 `passed` 或“零回归”。发布是否允许放行 `not_evaluated` / `failed` 由独立版本化的 `ApprovalPolicy` 裁决并写入批准记录。 | 保留 **[B] §2.5** `mark_unevaluated` 原则并补足策略版本化 | F7 门禁测试：未评估/不可信结果在默认策略下阻断发布，策略放行需显式 `ack_unverified` 与原因 |
| **I6** | **Capability-Declaring Sandbox Policy** | `SandboxRunner` 必须在调度前声明其运行环境可实际强制的能力集（`os_isolation`, `network_policy`, `max_memory_mb`, `max_cpu_seconds`, `max_output_bytes`, `max_concurrency`）。当执行请求声明了更高隔离需求而当前节点无法满足时，必须拒绝调度并返回 `503 SANDBOX_CAPABILITY_UNAVAILABLE`，禁止静默降级为无限制子进程执行。 | 修复 **[B] §2.4 & §3 #6**（平台沙箱检查不一致、缺少资源硬配额） | F8 能力拒绝单测 + 超时/超输出字节进程组终止测试 |
| **I7** | **Preview-Bound Approval & Crash-Recoverable Writeback Journal** | 发布必须遵循 `CreatePreview(TTL, candidate_digest, target_digest, eval_verdict_digest) -> Human Approval -> WritebackJournal`。外部写回分三阶段落盘：`INTENT`（写回前提交事务，记录前后预期摘要）→ `APPLIED`（条件替换目标文件并记录 `post_target_digest`）→ `COMMITTED`（提交发布版本与回执）。严禁依赖进程内 `ExitStack` 做跨边界补偿；崩溃后由 `WritebackReconciler` 依据日志对账（若目标已被第三方二次修改则标为 `CONFLICT_HELD` 保留现场）。明确分离 `rollback_internal`（恢复内部本体版本）与 `revert_external`（带前置摘要校验的外部目标撤回）。 | 修复 **[B] §2.7 & §3 #7**（`ExitStack` 进程崩溃失真、回滚未区分内外语义且缺 actor 校验） | F2 过期预览测试 + F6 写回后/DB提交前注入崩溃与重启对账测试 + 内外回滚双路径测试 |
| **I8** | **Unified Command Handler Across CLI, HTTP & Scoped MCP** | 浏览器 HTTP API、外部 Agent CLI（经 HTTP）与同信任域嵌入式 MCP 必须路由到同一套 `CommandHandler` 管线，统一执行：Schema 验参 → 主体/能力鉴权（含 `human_only` 门禁）→ `base_revision`/`If-Match` 前置检查 → 幂等收据 → 领域执行 → 审计事件写入。禁止 MCP 或 CLI 绕过服务层直写 SQLite 或产物卷。 | 修复 **[B] §3 #4**（CLI 与本地 MCP 权限、校验与存储边界分裂） | 契约测试：同一写动词经 HTTP、CLI、MCP 三入口触发完全一致的权限拒绝、幂等回执与审计事件 |
| **I9** | **Split `AgentExecutor` & `HostToolGateway` with Unknown-Delivery Reconciliation** | Agent 会话执行传输（`AgentExecutor`：start/attach/interrupt/status）与宿主受限工具暴露（`HostToolGateway`：按会话绑定 `draft_id`/`task_id` 与一次性 capability token）严格解耦，并通过能力握手公布支持特性（如原生问题、中断、续聊）。当上游传输断开且交付状态为 `delivery_unknown` 时，必须按持久 `operation_id` 对账，禁止盲目重发写操作。 | 落实 **[B] §2.3 & §6 分叉 4** | 离线/模拟传输协议测试：注入连接中断触发 `delivery_unknown` → 对账避免重复副作用 |
| **I10** | **End-to-End Traceability & Redaction Boundary** | 全链路贯通 `trace_id`（兼容 W3C `traceparent`）、`command_id`、`task_id`、`run_id`、`fence_token`、`operation_id`、`preview_id`、`approval_id`。提供 `SecretProvider` 与流式 `RedactionPolicy` 接口，在事件落库、错误回执与日志输出前强制脱敏。 | 修复 **[B] §3 #5 & #7**（缺少跨边界 trace 关联与统一脱敏契约） | 合成哨兵密钥注入测试：验证日志、SSE 事件、错误信封与诊断输出中零明文哨兵泄漏 |
| **I11** | **Wire-First Polyglot Interop via Golden Vectors** | Python 后端、TS 前端（`@ancrel/client-core`）与 CLI 之间不共享运行时代码，互操作性由 `schemas/*.v1.json` + OpenAPI + SSE 规范 + `schemas/golden-vectors/rsi-v1/` 黄金向量双向锁定。任一端破坏线路契约即触发 CI 失败。 | 落实 **[B] §5** 线路优先互操作并严格守卫 RFC-0001 I2 | CI 中 Python `pytest` 与 TS `vitest` 消费同一份黄金向量全部通过 |
| **I12** | **Zero Rule Studio Domain Leakage & Strict Provenance** | `packages/backend/**`、`schemas/**`、`examples/be.*` 及发布产物中严禁出现 `rule-studio` 领域词或源仓绝对路径。从源仓抽取设计的 `be.task-runtime` 与 `be.rsi-kernel` 如实记录 `provenance.mode: "extracted"`、`commit: "cf2c47642e0bffc8fc52cf955dc34150a9cfa69e"`、`rights: "org-internal; approved-by=owner; ref=item-27"`；原创合成的 `be.rsi-studio-template` 记录 `mode: "original"` + `references[]`。 | 延续 RFC-0001 I1 & I4，落实 **[B] §4 Layer 4 排除清单** | 扩展 `tooling/lint/leak/scan.mjs` + 后端词表检查 + `checkRights(strict=true)` 全过 |

---

## 3. 线路协议与契约规范（Wire Protocol & Schema Specification）

Phase 0 将在 `schemas/` 目录冻结以下 5 份 JSON Schema（Draft 2020-12，与现有 `schemas/*.v1.json` 遵循相同命名与离线 `$ref` 规范，自动被 `tooling/catalog/src/publish/index.ts` 发布至 `/v/<release>/schemas/`）。

### 3.1 `ancrel.cli.v1` 统一 CLI 信封与退出码规范（`schemas/cli-envelope.v1.json`）

审计 **[B] §5** 指出当前基线尚未发布 `ancrel.cli.v1` Schema。本 RFC 正式冻结该规范，作为未来 `@ancrel/cli` 与所有基于 Ancrel RSI 模板构建的宿主 CLI（首个实现为 `ancrel-prompt-studio`）的统一控制面协议：

- **流分离**：`stdout` 在 `--json` 模式下仅输出单个合法 JSON 对象（或在 `--follow` 流式跟随模式下输出逐行 NDJSON，每行一个合法事件/最终信封）；进度提示与人类诊断文本一律走 `stderr`。
- **请求标头契约**：所有写命令支持 `--idempotency-key`（映射 HTTP `Idempotency-Key`）、`--if-match`（映射 `If-Match`）、`--actor`（本机模式映射 `X-Actor`，共享模式由认证凭据推导）、自动注入或透传 `traceparent`。
- **确定性退出码（严格 3 档基础码 + 结构化领域子码）**：
  - **`0`**：命令完成并成功（含 `--no-wait` 异步提交成功入队，`receipt.state = "queued"`）。
  - **`1`**：运行时或领域未完成/失败——包括任务失败、乐观锁冲突、服务不可用、鉴权拒绝，以及 `--wait` 阻塞等待中遇到人工介入暂停（`WAITING_INPUT`）。使用退出码 `1` 阻止朴素 shell `cmd1 && cmd2` 在需要人工介入时错误继续执行，同时通过 `error.code`、`receipt.state` 与 `next` 指导 Agent 精确采取下一步动作。
  - **`2`**：CLI 用法错误、参数/Schema 校验失败，或发现客户端/宿主/目录 `release` / `contract_version` 不匹配（与现有 `skills/ancrel/SKILL.md` 第 10 行 exit code `2` 约定完全对齐）。

**与 Rule Studio 既有退出码的无损映射表**：

| 场景 | Rule Studio 旧退出码 | `ancrel.cli.v1` 退出码 | `ok` | `receipt.state` | `error.code` | `retryable` | `next.action` |
|---|---|---|---|---|---|---|---|
| 成功完成 | `0` | **`0`** | `true` | `succeeded` / `queued` | `null` | — | 可选建议下一步 |
| 参数/用法/版本不匹配 | `2` | **`2`** | `false` | `null` | `VALIDATION_ERROR` / `VERSION_MISMATCH` | `false` | `fix_input` |
| 等待人工介入（`--wait`） | `3` | **`1`** | `false` | `waiting_input` | `WAITING_INPUT` | `true` | `respond_intervention` |
| 宿主/沙箱/上游不可用 | `4` | **`1`** | `false` | `null` | `UNAVAILABLE` / `SANDBOX_CAPABILITY_UNAVAILABLE` | `true` | `retry_after` |
| 任务执行失败 | `5` | **`1`** | `false` | `failed` | `TASK_FAILED` | 视原因 | `inspect_events` |
| 乐观锁/幂等/预览冲突 | `6` | **`1`** | `false` | `null` | `CONFLICT` / `IDEMPOTENCY_MISMATCH` / `PREVIEW_EXPIRED` | `false` | `refresh_and_recreate` |
| 授权/人审边界拒绝 | `7` | **`1`** | `false` | `null` | `UNAUTHORIZED` / `HUMAN_APPROVAL_REQUIRED` | `false` | `request_human_approval` |

**规范信封示例（`waiting_input` 场景）**：

```json
{
  "schema_version": "ancrel.cli.v1",
  "ok": false,
  "command": "eval.run",
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "data": {
    "intervention_id": "intv_01J...",
    "kind": "question"
  },
  "receipt": {
    "schema_version": 1,
    "scope_id": "scope_prompt_demo",
    "task_id": "task_01J...",
    "run_id": "run_01J...",
    "state": "waiting_input",
    "idempotency_key": "idem_eval_001",
    "result_digest": null
  },
  "error": {
    "code": "WAITING_INPUT",
    "message": "Task paused pending human answer to intervention intv_01J...",
    "retryable": true,
    "details": { "deadline_at": "2026-12-03T12:00:00Z" }
  },
  "next": {
    "action": "respond_intervention",
    "hint": "Inspect intervention options and submit response, then resume waiting.",
    "command_template": "ancrel-prompt-studio intervention show intv_01J... --json"
  },
  "meta": {
    "host_version": "0.3.0",
    "api_version": "1",
    "elapsed_ms": 142
  }
}
```

### 3.2 任务与事件流契约（`schemas/rsi-task.v1.json` + SSE 游标规范）

- **Task 状态机**：`draft -> queued -> running -> (waiting_input <-> running) | (cancelling -> cancelled) | succeeded | failed`。终态集合为 `{succeeded, failed, cancelled}`；终态不可逆（重试必须通过 `resume` 或 `restart` 创建新 `run_id` / `attempt + 1`）。
- **核心实体字段**：
  - `Task`: `task_id`, `scope_id`, `task_type`, `status`, `active_run_id`, `last_event_seq`, `input_digest`, `trace_id`, `created_by`, `created_at`, `updated_at`。
  - `Run`: `run_id`, `task_id`, `attempt`, `status`, `owner_id`, `fence_token`, `lease_expires_at`, `checkpoint_ref`, `error`。
  - `TaskEvent`: `task_id`, `seq`（integer ≥ 1，单 task 内严格连续递增）, `run_id`, `kind`（`state_changed | progress | delta | artifact_emitted | intervention_opened | intervention_resolved | terminal`）, `dedup_key`, `trace_id`, `payload`, `created_at`。
  - `Intervention`: `intervention_id`, `task_id`, `run_id`, `fence_token`, `kind`（`question | runtime_permission | publish_approval`）, `prompt`, `schema`, `deadline_at`, `status`（`pending | answered | expired | cancelled`）, `response`, `responded_by`。
  - `IdempotencyReceipt`: `scope_id`, `endpoint`, `idempotency_key`, `request_digest`, `http_status`, `response_body`, `created_at`。
- **SSE 游标与 `@ancrel/client-core` 对接规范**：
  - 端点：`GET /api/v1/tasks/{task_id}/events?after_seq=<int>`；同时解析请求头 `Last-Event-ID`，服务端取 `effective_cursor = max(after_seq, last_event_id, 0)`。
  - 帧格式：每个持久化事件发射 `id: <seq>\nevent: <kind>\ndata: <TaskEvent JSON>\n\n`；保活心跳发射 `event: heartbeat\ndata: {"ts":"..."}\n\n`（**不带 `id:`**，防止污染游标）。
  - 终态关闭：一旦任务处于终态且 `seq <= task.last_event_seq` 全部发送完毕，服务端发射 `event: terminal`（其 `id` 即最终 `seq`）并立即关闭 HTTP 响应流。
  - 前端 `@ancrel/client-core` 消费方式：`subscribe({ url, cursor, commitCursor: 'on-dispatch', isTerminal: f => f.event === 'terminal', onUnexpectedEof: 'reconnect' })`，客户端按 `(task_id, seq)` 去重。

### 3.3 本体、草稿、评估与写回契约（`schemas/rsi-{ontology,eval,release}.v1.json`）

| Schema 文件 | 核心对象 | 关键不变量字段 |
|---|---|---|
| `schemas/rsi-ontology.v1.json` | `Scope`, `ArtifactRef`, `OntologyRevision`, `Draft`, `DraftChange`, `UnifiedDiffPayload` | `ArtifactRef` 含 `parent_artifact_id`, `relative_uri`, `sha256`, `bytes`, `complete`；`Draft` 含 `base_revision_id`, `revision`（单调整数）, `content_digest`, `external_audit_status`（`clean \| external_modified`）；`UnifiedDiffPayload` 直接对应 `@ancrel/workspace/diff` 的 `UnifiedDiffBlock` 输入 |
| `schemas/rsi-eval.v1.json` | `EvaluationSuite`, `EvaluationRun`, `EvaluationTierSummary`, `EvaluationCaseResult`, `ApprovalPolicy` | `verdict ∈ {passed, failed, not_evaluated, untrusted}`；`trust_level ∈ {verified, partial, untrusted, none}`；`tiers[]` 支持宿主自定义分层（如 `incremental / scope_guard / historical_guard`）与跨层去重计数；`input_fingerprint` 锁定复现条件；`violations[]` 显式列出不可忽略/可忽略告警 |
| `schemas/rsi-release.v1.json` | `ReleasePreview`, `ApprovalRecord`, `WritebackJournalEntry`, `ReleaseRecord`, `RollbackRequest` | `ReleasePreview` 绑定 `preview_id`, `candidate_digest`, `target_digest`, `eval_run_id`, `eval_verdict`, `diff_digest`, `expires_at`, `requires_unverified_ack`；`WritebackJournalEntry` 绑定 `phase ∈ {INTENT, APPLIED, COMMITTED, RECONCILED, CONFLICT_HELD, REVERTED}`, `pre_target_digest`, `post_target_digest`；`RollbackRequest` 显式区分 `mode ∈ {internal_revision, external_revert}` |

### 3.4 跨语言黄金向量（`schemas/golden-vectors/rsi-v1/`）

Phase 0 同步落地 8 组静态黄金测试向量（只含合成数据，零业务词）：
1. `01-cli-success.json` & `02-cli-waiting-input.json` & `03-cli-conflict-error.json`（校验 `cli-envelope.v1.json`）
2. `04-task-lifecycle-events.ndjson` & `05-sse-cursor-resume.txt`（校验 `rsi-task.v1.json` + `@ancrel/client-core` `decodeSse`/`subscribe` 断线续传与终态关闭）
3. `06-draft-diff-and-conflict.json`（校验 `rsi-ontology.v1.json` + `@ancrel/workspace/diff` 适配）
4. `07-eval-verdicts-matrix.json`（覆盖 `passed / failed / not_evaluated / untrusted` 四态）
5. `08-preview-writeback-journal.json`（覆盖 `INTENT -> APPLIED -> COMMITTED` 与崩溃恢复 `RECONCILED / CONFLICT_HELD`）

---

## 4. Wave 2a (v0.3.0) 包架构、SPI 与参考模板设计

### 4.1 Python 原生工作区拓扑（`packages/backend/python/`）

遵循 RFC-0001 §3.4 与 `packages/backend/python/README.md`，在 `packages/backend/python/` 建立原生 `uv` workspace（Python `>=3.12`，Hatchling wheel，`uv.lock` 锁定依赖）：

```text
packages/backend/python/
├── pyproject.toml                       # [tool.uv.workspace] members = ["task-runtime", "rsi-kernel", "rsi-studio-template"]
├── uv.lock                              # 精确锁定依赖
├── .python-version                      # 3.12
├── task-runtime/                        # be.task-runtime · PyPI: ancrel-task-runtime · import: ancrel_task_runtime
│   ├── pyproject.toml
│   ├── ancrel.export.json               # 由原生导出脚本生成，CI 校验
│   ├── src/ancrel_task_runtime/
│   └── tests/
├── rsi-kernel/                          # be.rsi-kernel · PyPI: ancrel-rsi-kernel · import: ancrel_rsi_kernel
│   ├── pyproject.toml                   # 依赖 workspace 内 ancrel-task-runtime
│   ├── ancrel.export.json
│   ├── src/ancrel_rsi_kernel/
│   └── tests/
└── rsi-studio-template/                 # be.rsi-studio-template · kind: service-template · import: ancrel_rsi_studio_template
    ├── pyproject.toml                   # 依赖 ancrel-task-runtime, ancrel-rsi-kernel, fastapi, uvicorn, httpx
    ├── ancrel.export.json
    ├── src/ancrel_rsi_studio_template/
    └── tests/
```

### 4.2 `be.task-runtime`（`ancrel-task-runtime` / `ancrel_task_runtime`）

- **定位**：通用、领域无关的可恢复长任务执行内核与游标持久化事件流（`kind: "library"`, `stability: "experimental"`, `provenance.mode: "extracted"`, `rights: "org-internal; approved-by=owner; ref=item-27"`，来源：`task_runner.py`, `tasks.py`, `db.py`, `task_deltas.py` @ `cf2c47642e0bffc8fc52cf955dc34150a9cfa69e`）。
- **模块布局**：
  - `models.py`：Pydantic v2 领域模型（与 `schemas/rsi-task.v1.json` 严格对齐：`Task`, `Run`, `TaskEvent`, `Intervention`, `IdempotencyReceipt`, `TaskStatus`, `EventKind`）。
  - `errors.py`：结构化异常层次（`StaleFenceError`, `ActiveRunConflictError`, `IdempotencyMismatchError`, `InvalidStateTransitionError`, `InterventionExpiredError`, `TaskNotFoundError`）。
  - `ports.py`：核心 `typing.Protocol` 抽象：
    ```python
    class TaskStore(Protocol):
        def migrate(self) -> None: ...  # 显式启动期迁移，热路径禁调
        def create_task(self, req: CreateTaskRequest, idempotency: IdempotencyContext | None = None) -> TaskReceipt: ...
        def claim_next_run(self, owner_id: str, lease_seconds: int, task_types: Sequence[str] | None = None) -> Run | None: ...
        def renew_lease(self, run_id: str, owner_id: str, fence_token: int, lease_seconds: int) -> bool: ...
        def recover_expired_leases(self, now: datetime) -> list[RecoveredRun]: ...
        def append_event_and_transition(self, cmd: TransitionCommand) -> TaskEvent: ...  # 同事务更新状态/seq/回执
        def open_intervention(self, req: OpenInterventionRequest) -> Intervention: ...
        def respond_intervention(self, req: RespondInterventionRequest) -> InterventionResult: ...

    class EventLog(Protocol):
        def list_events(self, task_id: str, after_seq: int = 0, limit: int = 200) -> list[TaskEvent]: ...
        def get_task_head(self, task_id: str) -> TaskHead: ...

    class EventNotifier(Protocol):
        async def publish(self, task_id: str, seq: int) -> None: ...
        def subscribe(self, task_id: str) -> AsyncIterator[int]: ...  # 唤醒提示，丢消息由 EventLog 兜底

    class TaskExecutor(Protocol):
        task_type: str
        async def execute(self, ctx: RunContext) -> RunOutcome: ...
    ```
  - `sqlite_store.py`：默认 SQLite WAL 适配器（`BEGIN IMMEDIATE`、部分唯一索引 `idx_runs_single_active`、`busy_timeout=5000`、独立 `migrate()`、零热路径 DDL、无业务表耦合）。
  - `deltas.py`：可插拔文本 delta 合并器（2 KiB / 250 ms 窗口 + 非 delta 事件强制屏障，默认内存+事务提交，不强依赖跨进程 `mmap`/`flock`）。
  - `runner.py` & `context.py`：`TaskRunner`（按 `task_type` 注册表注入 `TaskExecutor`，彻底剥离原 `TaskRunner.__init__` 中硬编码的 backtest/export）、周期租约恢复、并发上限控制（`max_concurrency`）、`RunContext`（自动心跳、`assert_fence`、协作取消检测 `check_cancelled`、checkpoint 保存与原子终结 `finalize`）。
  - `sse.py`：框架无关的异步 SSE 帧生成器（支持 `after_seq` / `Last-Event-ID`、`EventNotifier` 唤醒 + fallback 补读、`terminal` 追平关闭）。
  - `notifier.py`：`InProcessEventNotifier` 默认实现（零外部依赖）。
  - `export.py`：从 `pyproject.toml` 读取真实版本并生成 `ancrel.export.json`。

### 4.3 `be.rsi-kernel`（`ancrel-rsi-kernel` / `ancrel_rsi_kernel`）

- **定位**：领域无关的 RSI 状态机、4 组业务适配器 SPI、沙箱与 Agent 边界、草稿隔离、评估门禁、HITL 与崩溃安全写回内核（`kind: "library"`, `stability: "experimental"`, `provenance.mode: "extracted"`, `rights: "org-internal; approved-by=owner; ref=item-27"`，来源：`preset_drafts.py`, `release_preview.py`, `writeback.py`, `agent_questions.py`, `backtest_task.py`, `replay_checks.py`, `agent_runtime.py`, `acp_tools.py` @ `cf2c47642e0bffc8fc52cf955dc34150a9cfa69e`）。
- **4 组核心领域适配器 SPI（`src/ancrel_rsi_kernel/ports/`）**：

| SPI 端口 | 职责与方法契约 | 宿主替换方式 |
|---|---|---|
| **`OntologyAdapter`** | `normalize(files) -> CanonicalPayload`、`validate(payload) -> list[ValidationError]`、`compute_digest(payload) -> str`、`compute_diff(base, candidate) -> UnifiedDiffPayload`、`serialize/deserialize` | Prompt Studio 用模板+变量 Schema；Policy Studio 用规则集；Workflow Studio 用 DAG |
| **`EvidenceAdapter` & `Evaluator`** | `select_suites(scope_id, target_ref) -> EvaluationSuite`、`freeze_inputs(suite, candidate_digest) -> FrozenEvalContext`、`evaluate(ctx, sandbox: SandboxRunner) -> EvaluationResult`（必须返回四态 `verdict` + `trust_level` + 分层/去重指标 + `violations`） | 宿主定义样本分层、抽样策略与回放引擎；内核强制不可将缺失证据折算为 `passed` |
| **`DomainVerbPlugin`** | `namespace: str`、`describe_verbs() -> list[VerbSpec]`（含 JSON Schema、所需 capability、是否 `human_only`、幂等域）、`handle(verb, ctx: CommandContext, payload) -> CommandResult` | 宿主在通用动词（`inspect / draft / diff / eval / preview / publish / rollback`）之外挂载领域专有动作，自动复用同一鉴权/幂等/审计管线 |
| **`CommitAdapter` & `ApprovalPolicy`** | `CommitAdapter`: `inspect_target(uri) -> TargetSnapshot(digest)`、`apply_conditional(uri, expected_digest, payload) -> ApplyResult(post_digest)`、`verify_applied(uri, expected_post_digest) -> bool`、`supports_external_revert: bool`、`revert_external(...)`；`ApprovalPolicy`: `policy_version: str`、`check_release(preview, eval_result, ack_unverified) -> PolicyDecision` | 宿主决定写回到本地文件、Git 仓库、图存储或配置中心，并独立版本化审批门槛策略 |

- **2 组运行时与安全边界端口（落实 D4 & I6/I10）**：
  - **`AgentExecutor`**：`capabilities() -> ExecutorCapabilities`、`start_session(req)`、`attach_session(session_id)`、`send_turn(session_id, operation_id, prompt)`、`interrupt(session_id)`、`reconcile_operation(session_id, operation_id) -> DeliveryStatus`（处理 `delivery_unknown` 对账）。
  - **`HostToolGateway`**：按 `(session_id, scope_id, draft_id)` 签发短时 capability token，将受限工具调用路由到统一 `CommandHandler`，永不直接暴露数据库或文件系统。
  - **`SandboxRunner`**：`declared_capabilities() -> SandboxCapabilities`、`run(spec: SandboxExecutionSpec) -> SandboxResult`（能力不足立即抛出 `SandboxCapabilityUnavailableError`）。
  - **`SecretProvider` & `RedactionPolicy`**：抽象密钥解析（仅在受控启动点注入，不进入本体或草稿）与流式脱敏过滤。
- **崩溃安全写回状态机（`WritebackJournal` + `WritebackReconciler`）**：

```mermaid
stateDiagram-v2
    [*] --> INTENT : "1. 事务落盘写入意向 (preview_id, pre_target_digest, intent_digest)"
    INTENT --> APPLIED : "2. CommitAdapter 条件写回成功 (记录 post_target_digest)"
    INTENT --> CONFLICT_HELD : "前置摘要不匹配 / 外部已变更"
    APPLIED --> COMMITTED : "3. 事务提交正式 Release 与幂等回执"
    INTENT --> RECONCILED : "崩溃恢复: 目标仍为 pre_target_digest -> 安全中止并标记未应用"
    APPLIED --> RECONCILED : "崩溃恢复: 目标等于 post_target_digest -> 补完 Release 提交"
    APPLIED --> CONFLICT_HELD : "崩溃恢复: 目标既非 pre 也非 post -> 保留外部修改待人工裁决"
    COMMITTED --> REVERTED : "显式 revert_external (前置摘要校验通过)"
    COMMITTED --> [*]
    RECONCILED --> [*]
    CONFLICT_HELD --> [*]
    REVERTED --> [*]
```

### 4.4 `be.rsi-studio-template`（Prompt Studio 参考宿主 + CLI + 前端参考控制台）

- **定位**：首个 `kind: "service-template"` 目录条目（`ecosystem: "pypi"`, `name: "ancrel-rsi-studio-template"`, `import: "ancrel_rsi_studio_template"`, `stability: "experimental"`, `provenance.mode: "original"`, `origin: "ancrel"`, `references[]` 指向 `rule-studio` @ `cf2c47642e0bffc8fc52cf955dc34150a9cfa69e` 架构设计文档与 CLI/Skill 约定）。
- **100% 合成领域（零 Rule Studio 业务泄漏）**：
  - **合成本体**：客户支持摘要 Prompt 包（`system.md`、`variables.yaml`、`rubric.yaml`），导出目标为工作区中的 `prompts/support-summary.yaml`。
  - **合成证据**：12 条原创英文/双语合成评估样例（6 条失败待修 `incremental` + 4 条同域护栏 `scope_guard` + 2 条历史必过 `historical_guard`）。
  - **内置确定性离线执行器**：`OfflinePromptAgentExecutor`（支持脚本化生成候选草稿、发起 HITL 提问、模拟 `delivery_unknown` 断线对账），确保零外部 LLM API Key 即可在 CI 全自动跑通完整闭环。
  - **双入口控制面**：
    1. **HTTP + SSE 服务**（`ancrel-prompt-studio serve`）：基于 FastAPI + Uvicorn，全部端点经 `CommandHandler` 执行，暴露 OpenAPI 3.1 与 `GET /api/v1/tasks/{task_id}/events` SSE 游标流。
    2. **Agent CLI + Skill**（`ancrel-prompt-studio <verb> --json`）：纯 HTTP 客户端（测试强制断言零 `sqlite3` 导入），100% 遵守 `ancrel.cli.v1` 信封与 `0/1/2` 退出码；配套包内 `SKILL.md`（与 `examples/be.rsi-studio-template/SKILL.md` 逐字节一致校验）。
  - **Ancrel 前端参考控制台**（位于 `examples/be.rsi-studio-template/console/`，严格保持与 `packages/backend/` 零代码依赖）：
    - 使用 `@ancrel/tokens`、`@ancrel/ui`、`@ancrel/workspace`（`WorkspaceShell` 布局、`DataTable` 证据与逐样本评估对照、`UnifiedDiffBlock` 候选/预览差异、`EventList` 任务实时事件、`Transcript` + `ChatComposer` HITL 交互与回答）以及 `@ancrel/client-core`（`createHttpClient` + `subscribe`）。
    - 控制台 README 明确标注 Single-Node Durable Profile 的故障域、数据目录、主体约定与沙箱能力声明。

### 4.5 延后至 Wave 2b（v0.4+）的演进边界

| 延后项 | 延后原因 | 解锁前置条件 |
|---|---|---|
| `be.secret-provider`（KMS/Vault + 跨进程脱敏） | 强依赖组织实际 KMS/密钥托管环境；v0.3.0 先在 kernel 冻结 `SecretProvider` + `RedactionPolicy` 接口与合成哨兵测试 | 确认目标 KMS 提供方与轮换/撤销 SLA |
| Multi-Node HA 适配器（Postgres + S3/GCS + Redis） | 拒绝无证据的 HA 宣称（**[B] §6 分叉 3**） | 交付双节点 worker 故障切换、DB 故障转移、对象存储对账与 `benchmarks` 原始压测报告 |
| 独立 `@ancrel/cli`（npm 目录客户端） | 避免与后端三包争夺 Wave 2a 关键路径；本 RFC 已冻结共享的 `ancrel.cli.v1` 协议 | Wave 2a 落地后作为独立轻量 PR 交付 |
| Go / TS / Rust 第二语言宿主 | 验证 Python 参考宿主与线路协议稳定后再扩语言 | 以 `schemas/golden-vectors/rsi-v1/` 作为跨语言准入门槛 |

---

## 5. Ancrel 双读目录、文档站与 CI 升级方案

审计 **[B] §5** 明确指出了当前 Ancrel 发布管线中阻断真实 `be.*` 条目发布的 5 处 Wave 1b 专用硬编码。本节给出精确到文件的改造方案，同时确保 v0.2.0 全部 32 个 `fe.*` 条目与 `be.example-queue` 404 负例**零退化**。

### 5.1 Catalog Schema、Adapter 与 Publisher 升级

| 文件 | 现状限制 | Wave 2a 改造方案 |
|---|---|---|
| `tooling/catalog/src/schemas.ts` | `schemaNames` 仅含 5 个目录/token schema | 新增 `'cli-envelope'`, `'rsi-task'`, `'rsi-ontology'`, `'rsi-eval'`, `'rsi-release'`，确保 `compileSchemas()` 离线预编译所有 `*.v1.json` 并在 `verify/checks.ts` 逐一验证发布一致性 |
| `tooling/catalog/src/model.ts` | `contentPages()` 仅跳过 `content/components`，未跳过 `content/backend` | 将跳过目录扩展为 `content/components` 与 `content/backend`（后端条目文档仅经 descriptor 显式注册，防止 `unlisted` 文档意外进入导航） |
| `tooling/catalog/src/adapters/backend.ts` | 仅校验 `ancrel.export.json` JSON Schema，未校验 `contractRef` 路径合法性 | 增加校验：`contractRef` 必须指向发布快照内合法相对路径（`raw/backend/<slug>.md` 或 `schemas/*.v1.json`），禁止绝对路径或 `..` 逃逸 |
| `tooling/catalog/src/publish/files.ts` | `mime` 映射缺少 `.py`, `.sh`, `.yaml`, `.yml` | 补充 `.py` / `.sh` / `.yaml` / `.yml` -> `text/plain; charset=utf-8`，确保 `examples/be.*/` 下的 Python/CLI 示例以严格 MIME 提供服务 |
| `tooling/catalog/src/publish/index.ts` | `publishDocs()` 已原生支持 `backend/` 分组进 `llms.txt` 与 `llms-full.backend.txt` | 保持既有投影逻辑；增加单元测试覆盖公开 `be.*`（`library` 与 `service-template`）的索引、SHA-256、示例拷贝与 `llms.txt` 链接 |
| `skills/ancrel/SKILL.md` | 步骤 1 与 4 仅描述 `@ancrel/*` npm lockfile 与前端 token 消费 | 扩充跨语言发现说明：根据条目 `layer`/`language` 分别核对 `pnpm-lock.yaml`（FE）或 `uv.lock`（Python BE），读取 `api.entrypoint`、`api.contractRef` 与配套 `schemas/*.v1.json` |

### 5.2 Release Verifier 去硬编码（`tooling/catalog/src/verify/checks.ts`）

1. **移除 32 项硬编码（L78）**：不再写死 `assert.equal(ids.length, 32)`，改为从 `loadDescriptors(root).filter(d => !d.unlisted)` 推导权威集合，并加防退化下限断言：前端条目数 `>= 32`；当 release `>= 0.3.0` 时后端条目数 `>= 3`（覆盖 `be.task-runtime`, `be.rsi-kernel`, `be.rsi-studio-template`）。保留 `registry/be.example-queue.json` 双路径 404 负例检查与 `PENDING` 权利阻断。
2. **按 `layer` 分支验证路由与产物（L109–112）**：
   - `item.layer === 'frontend'`：强制存在 `docs/frontend/<slug>/index.html` 与 `playground/<id>/index.html`。
   - `item.layer === 'backend'`：强制存在 `docs/backend/<slug>/index.html`（不要求伪 TSX playground），并对其 `api.contractRef` 发 HTTP GET 验证 `200` 与严格 MIME。
3. **后端双向链接校验（L191–196）**：对每个 `docs/backend/<slug>/index.html` 解析 DOM `<a>` 链接，强制断言包含指向 `raw/backend/<slug>.md`、`registry/be.<slug>.json` 以及 `item.api.contractRef` 的版本化链接。

### 5.3 文档站路由、页面组件与 E2E 升级（`apps/docs/`）

- **新增路由** `apps/docs/app/docs/backend/[slug]/page.tsx`：对称于 `frontend/[slug]/page.tsx`，通过 `generateStaticParams()` 枚举 `page.itemId && page.slug.startsWith('backend/')`，`dynamicParams = false`。
- **导航分组** `apps/docs/components/shell/DocsLayout.tsx`：`groups` 更新为 `['start', 'frontend', 'backend', 'guides', 'recipes', 'adr', 'rfc']`，默认展开 `start`、`frontend`、`backend`。
- **右侧栏与正文适配** `apps/docs/components/content/Inspector.tsx` & `DocumentPage.tsx`：
  - 对 `layer === 'backend'` 展示 `Language`、`Ecosystem`、`Entrypoint`、`Contract Ref`（可点击链接）、复制安装/运行命令（`uv add ancrel-task-runtime` / `uv run ancrel-prompt-studio serve`），以及 `Constraints` / `Anti-patterns`。
  - 在 `Markdown.tsx` 中，当 `item.layer === 'backend'` 时，`<Include path={entry} />` 渲染静态代码块 + 后端契约/CLI 示例视图 + `Expected behavior`，**绝不挂载**仅支持 TSX 的 `<LiveDemo>`。
- **Playground 过滤** `apps/docs/app/playground/page.tsx` & `apps/docs/app/playground/[id]/page.tsx`：仅枚举 `item.layer === 'frontend'`，避免构建期读取不存在的 `samples/<be-slug>.tsx`；在 Playground 索引页增加“Backend Contracts & CLI Examples”导流区块链接至 `/docs/backend/*`。
- **E2E 测试升级** `apps/docs/e2e/docs.spec.ts`：
  - 将硬编码 `32` 改为动态读取 `model.json` 的 `items.length` 并断言 `>= 35`。
  - 新增测试用例：访问 `/docs/backend/task-runtime/`、`/docs/backend/rsi-kernel/`、`/docs/backend/rsi-studio-template/`（含无 JS 模式可读性与 `Raw Markdown` / `Registry JSON` / `Contract Ref` 链接 200 校验）；`/docs/catalog/?layer=backend&language=python` 筛选验证；中英文检索后端条目（如 `"任务运行时"` / `"task-runtime"` / `"RSI"`）。

### 5.4 CI 流水线升级（`.github/workflows/ci.yml` 与泄漏扫描）

升级现有占位 `backend-contract` job 为真正的原生构建与汇总发布流水线：

```text
[backend-python] (Python 3.12 + uv --locked)
  ├─ uv run ruff check . && uv run mypy
  ├─ uv run pytest (单测 + F1–F8 故障注入 + 黄金向量校验)
  ├─ uv run python -m ancrel_task_runtime.export  (及其他两包生成 ancrel.export.json，校验与 pyproject.toml 版本一致)
  └─ upload artifact: backend-python-exports

[frontend-and-release] (Node 22.22.0 + pnpm 9.15.0, needs: backend-python)
  ├─ download artifact -> packages/backend/python/*/ancrel.export.json
  ├─ pnpm lint + test + test:negative + build + typecheck + api:check + pack:all
  ├─ 跨语言黄金向量 TS 校验 (Ajv2020 + @ancrel/client-core)
  ├─ pnpm registry:build && pnpm docs:build && pnpm verify:release
  ├─ node tooling/lint/leak/scan.mjs (扩展覆盖 packages/backend/python/** 源码、dist wheel 与 export)
  └─ pnpm test:consumers && pnpm test:e2e && pnpm test:agent-replay
```

---

## 6. 六大架构分叉与 Owner 决策门（D1–D6）

以下 6 项决策直接回应审计报告 **[B] §6** 的 6 个架构分叉，需要 Owner 拍板签字后启动 Phase 0 实施。

### D1 · 交付形态：Python 库 SDK + 同进程参考宿主 vs 独立控制面 Sidecar 服务

- **推荐方案（Option A）**：**线路契约优先 + Python 库 SDK（`be.task-runtime`、`be.rsi-kernel`）+ 同进程 HTTP 参考宿主（`be.rsi-studio-template`）**。
- **备选方案（Option B）**：构建独立部署的控制面 Sidecar / 中心化 Task+RSI 微服务，所有 Studio 宿主通过 RPC/Webhook 接入。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：`rule-studio` 的强一致性核心（`tasks.append_event:249` 与业务状态变更共处同一数据库事务）在进程内库模式下天然成立，零跨服务分布式事务；本机与单节点部署极轻，适合桌面/内网 Studio 快速落地；同时由于线路协议（`schemas/rsi-*.v1.json`）先行冻结，并不锁死未来形态。
  - *Option A 缺点*：每个宿主独立运行自身任务调度与队列，跨宿主统一限流或全局审计需要额外汇聚；非 Python 宿主需按线路契约实现薄适配或待独立服务化。
  - *Option B 优点*：统一鉴权、跨产品全局队列、天然支持多语言宿主接入。
  - *Option B 缺点*：引入网络分区、跨服务两阶段提交（Outbox/Saga）与双倍运维复杂度；在尚无第二语言宿主或共享队列需求前属于过度设计，且直接破坏单机离线/轻量化体验。
- **推荐方案的具体交付物与理由**：交付 `ancrel-task-runtime`、`ancrel-rsi-kernel` 两个可独立 `uv add` 的 Python 包，以及同进程集成 FastAPI 的 `ancrel-rsi-studio-template` 参考宿主。理由：以最低部署摩擦验证完整 RSI 状态机与事务不变量，同时用冻结的线路契约保持服务化演进通道。
- **复议触发条件**：当组织内出现**第二个非 Python 宿主**需要与现有宿主共享同一任务调度队列、统一凭据库或跨产品全局并发配额时，按同一 `schemas/rsi-*.v1.json` 契约孵化独立控制面服务。

### D2 · Agent CLI / MCP 传输边界：API-First 统一命令处理器 vs 直连本地存储

- **推荐方案（Option A）**：**CLI 严格 API-First（HTTP + `ancrel.cli.v1`），嵌入式 MCP 在同信任域复用同一 `CommandHandler`（共享鉴权/能力/乐观锁/幂等/审计）；跨主机一律走受认证 HTTP API**。
- **备选方案（Option B）**：允许 CLI 与 MCP 直接读写本地 SQLite 文件和产物目录，绕过 HTTP 服务。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：`rule-studio` 的 `cli.py:176`（纯 HTTP 客户端，受 `test_cli_and_p3b.py:69` 保护）已证明 CLI 走 HTTP 可保持零存储耦合；而 `acp_tools.py:447` 的本地快捷路径暴露了校验与存储边界漂移风险。将 HTTP API、CLI 与同信任域 MCP 统一收敛到同一个 `CommandHandler`，能保证“同一动词无论从 UI、CLI 还是 MCP 发起，都有完全等价的权限门禁、幂等回执与审计记录”。
  - *Option A 缺点*：CLI 执行前需要宿主 HTTP 服务已启动（可通过 `serve` 或轻量按需拉起缓解）；MCP 需维护会话级 capability token 传递。
  - *Option B 优点*：无需启动常驻 HTTP 服务即可离线操作本地库。
  - *Option B 缺点*：把 SQLite 锁竞争、schema 迁移、磁盘权限和敏感凭据直接暴露给不可信的 Agent 执行环境；极易形成 CLI/MCP/UI 三套不一致的校验逻辑，无法向共享多租户部署演进。
- **推荐方案的具体交付物与理由**：交付 `CommandHandler` / `CommandRouter`（在 `be.rsi-kernel`）、`ancrel-prompt-studio` 纯 HTTP CLI（附静态导入测试断言零 `sqlite3` 依赖）、`HostToolGateway` 会话 token 鉴权与三入口等价性集成测试。理由：消除安全边界与幂等语义分裂。
- **复议触发条件**：若未来出现必须无守护进程运行的纯单机只读离线工具场景，仅允许以只读模式读取公开导出的只读快照，所有写动词仍强制经由受控 `CommandHandler`。

### D3 · 存储与高可用策略：SQLite-First 可插拔端口（v0.4 证据门禁 HA）vs Day-1 Postgres/Redis HA

- **推荐方案（Option A）**：**v0.3.0 默认交付 Single-Node Durable Profile（SQLite WAL + 本地文件产物卷 + `InProcessEventNotifier`），通过显式存储/事件/产物端口隔离实现；Multi-Node HA Profile 延后至 v0.4 并受双节点故障切换与基准证据门禁约束**。
- **备选方案（Option B）**：v0.3.0 首发即要求 PostgreSQL + S3/MinIO + Redis 集群作为唯一或默认运行栈。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：直接复用 `rule-studio` 经大量单机竞争与崩溃测试验证的 SQLite WAL 语义（`BEGIN IMMEDIATE` + 部分唯一索引），同时移除热路径 DDL 痛点；开发者 `uv run` 零外部中间件即可在 3 秒内启动完整参考宿主与全部故障注入测试；清晰的 `TaskStore`/`EventLog`/`ArtifactStore`/`EventNotifier` 端口保证迁移到 Postgres/S3/Redis 时业务与 kernel 代码零重写。
  - *Option A 缺点*：单机 SQLite 写者串行，且不支持跨主机多实例水平扩展（文档与模板 README 将明确告知该边界）。
  - *Option B 优点*：天然支持多节点写入、外部对象存储与跨实例通知。
  - *Option B 缺点*：显著抬高本地开发、CI 与轻量桌面/单机部署门槛；在缺乏真实业务多节点负载模型前仓促编写 HA 代码，容易交付“纸面 HA”（缺乏主从切换、脑裂与对象存储半完成恢复的实测证明）。
- **推荐方案的具体交付物与理由**：交付 4 组存储/事件抽象 Protocol + 零热路径 DDL 的 SQLite WAL 默认适配器 + 本地原子 staging `ArtifactStore` + 明确标注故障域的 Profile 文档。理由：坚守诚实工程纪律，先用单机耐久证明全部语义不变量，再以实测证据解锁 HA。
- **复议触发条件**：当任一下游产品需要多副本无中断发布、跨主机 worker 池或单库写入等待超出 SLO 时，在 Wave 2b 实现 Postgres + 对象存储 + Redis 适配器，并满足“双节点故障切换 + 对象存储对账 + `benchmarks` p95/p99 原始报告”门禁后升级 Profile。

### D4 · Agent 运行时与工具边界：拆分 `AgentExecutor` + `HostToolGateway` 双端口 vs 单一统一协议

- **推荐方案（Option A）**：**将 `AgentExecutor`（会话启动/续连/中断/未知交付对账）与 `HostToolGateway`（按会话绑定的受限宿主动词工具）拆分为两个独立端口，并以能力握手显式公布支持特性**。
- **备选方案（Option B）**：强制把所有 Agent 供应商与宿主工具压平到单一统一协议（如纯 MCP 或纯 HTTP Webhook）。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：`rule-studio` 同时对接了 Offline、ACP（stdio JSON-RPC）和 Codex AppServer（`agent_runtime.py:279,447`），并按上下文动态裁剪 MCP 工具集（`acp_tools.py:426`）。实战表明，不同 Agent 运行时在“原生结构化提问、线程恢复、取消与网络断开后交付未知”上的能力差异巨大。拆为双端口后，宿主侧安全能力（`HostToolGateway`）与供应商传输差异（`AgentExecutor`）彻底解耦，UI 可根据能力握手精确决定是否展示“中断/原生提问/续聊”控件。
  - *Option A 缺点*：抽象层比单一接口多一组端口与能力协商对象，接入新供应商需实现 `AgentExecutor` 适配器。
  - *Option B 优点*：表面接口数量少，概念简单。
  - *Option B 缺点*：强行取最小公分母会丢失原生 HITL 问题、协作取消与 `delivery_unknown` 对账能力；或者被迫在协议中塞入大量非标准扩展字段，导致 UI 与 kernel 充满供应商特判。
- **推荐方案的具体交付物与理由**：在 `be.rsi-kernel` 交付 `AgentExecutor`（含 `ExecutorCapabilities` 与 `reconcile_operation`）与 `HostToolGateway`（含会话 capability token 校验）双端口，在 `be.rsi-studio-template` 交付 `OfflinePromptAgentExecutor` 与模拟 stdio 断连测试。理由：同时守住宿主工具安全边界与多 Agent 供应商演化弹性。
- **复议触发条件**：若行业内出现被所有目标 Agent 运行时原生统一支持、且覆盖会话恢复/中断/未知交付对账的标准协议，可将 `AgentExecutor` 收缩为该单一标准的适配层。

### D5 · RSI 模板分发形态：版本化 SDK + 可运行合成蓝图 vs Copier 代码生成脚手架

- **推荐方案（Option A）**：**以版本化核心 SDK（`be.task-runtime` + `be.rsi-kernel`）承接全部通用状态机，辅以一个可直接运行的 100% 合成参考蓝图（`be.rsi-studio-template` Prompt Studio + 4 组显式 SPI 适配器）**。
- **备选方案（Option B）**：交付 Copier / Cookiecutter 模板，通过变量替换一次性生成整个后端与前端仓库代码。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：核心不变量（租约 fence、SSE 游标、WritebackJournal 对账、评估门禁）封装在有版本号与测试套件的 SDK 包中，下游 Studio 通过 `uv update` 即可获得安全修复与状态机升级；参考蓝图本身在 CI 中持续编译、测试并与 Ancrel 文档站/前端控制台同步演进，永不腐烂。
  - *Option A 缺点*：新团队启动项目时需参考蓝图手建 4 组适配器与项目骨架（约 200–400 行薄胶水代码），不如一条脚手架命令快。
  - *Option B 优点*：新项目初始化只需一条命令，目录结构高度可定制。
  - *Option B 缺点*：生成后的样板代码立即与上游分叉，修复一个租约竞态或写回对账漏洞需要人工向所有下游仓库发补丁（三向合并成本极高）；在尚未用第二个真实业务验证通用/特化边界前写死脚手架模板，返工率极高。
- **推荐方案的具体交付物与理由**：交付版本化 Python SDK + 可一键启动并完整跑通 8 项故障注入的 Prompt Studio 蓝图（`be.rsi-studio-template`）+ 配套前端参考控制台（`examples/be.rsi-studio-template/console/`）。理由：最大化上游持续治理能力，最小化早期过早抽象风险。
- **复议触发条件**：当第二个真实业务宿主（如 Workflow Studio 或 Policy Studio）基于同一 SDK 跑通完整垂直闭环、明确哪些薄胶水文件高度重复后，再在 v0.4+ 之上叠加轻量级初始化脚手架（仍调用版本化 SDK，不拷贝内核代码）。

### D6 · Wave 2a (v0.3.0) 纵切范围：完整垂直 RSI 闭环 vs 仅 `be.task-runtime` vs 全量迁移 39k LOC

- **推荐方案（Option A）**：**完整垂直 RSI 最小闭环 —— `be.task-runtime` + `be.rsi-kernel` + `be.rsi-studio-template`（Prompt Studio + CLI + FE Console）+ Catalog/Docs/CI `be.*` 全链路解锁 + 32 个既有 FE 条目零退化**。
- **备选方案（Option B）**：Wave 2a 仅交付 `be.task-runtime` 单个库 + Catalog 解锁，RSI 内核与模板推迟到 v0.4。
- **备选方案（Option C）**：将 `rule-studio` 的 39,011 行后端整体抽取重构为 Ancrel 平台。
- **优缺点权衡（基于 Rule Studio 证据）**：
  - *Option A 优点*：能够在一个版本周期内端到端证明组织级 RSI 模板（证据 → 草稿 → 沙箱评估/Diff → HITL 预览批准 → 崩溃安全写回 → 回滚）与 Ancrel 前端（v0.2.0）+ CLI（`ancrel.cli.v1`）+ 后端三平面协同工作；同时避免孤立设计 `be.task-runtime` 导致接口脱离 RSI 真实消费场景；交付体量受控（约 3,500–5,000 行干净原创/提纯 Python + 契约 + 控制台示例），可被 4–5 个并行 worker 高质量交付。
  - *Option A 缺点*：相比 Option B 增加了 `be.rsi-kernel` 与合成参考宿主的开发与验收工作量，需要严格的 Phase 0 契约冻结与并行所有权划分。
  - *Option B 优点*：范围最小，最容易快速合入。
  - *Option B 缺点*：无法验证人审预览、写回对账、`not_evaluated` 门禁与三平面联动；只交任务队列无法回答组织“如何快速孵化下一个 Studio”的战略命题，也无法校验 `service-template` 目录分支。
  - *Option C 优点*：试图一步到位覆盖所有存量能力。
  - *Option C 缺点*：直接拖入 39k LOC 的回流/清洗/词表/平台耦合代码（**[B] §4 Layer 4**）与未验证的 HA 债，必然破坏 I4/I12 零领域泄漏并拖垮 Wave 2 节奏。
- **推荐方案的具体交付物与理由**：交付 3 个公开 `be.*` 目录条目（2 个 `library` + 1 个 `service-template`）、5 份冻结线路 Schema + 8 组黄金向量、双读文档站后端路由与 CI Python 管线，并通过 F1–F8 故障注入验收。理由：在可控规模下交付完整可复用的组织级 RSI 架构证明。
- **复议触发条件**：若 Phase 0 结束后发现单轮资源受限，可在保持 Phase 0 契约不变的前提下，先合入 `be.task-runtime` 为 v0.3.0-alpha.1，再于同一分支顺次合入 `be.rsi-kernel` 与 `be.rsi-studio-template` 发布正式 v0.3.0。

---

## 7. 风险矩阵、版本与治理

### 7.1 风险矩阵与缓解策略

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| SQLite 单库写锁竞争导致 SSE 延迟升高 | 高并发写事件时尾延迟恶化 | 彻底清除热路径 DDL（I2）；事务内禁止执行文件/网络 I/O（写回拆分为 `INTENT` / 外部 IO / `COMMITTED`）；引入文本 delta 合并与 `InProcessEventNotifier` 替代 150ms 盲轮询 |
| Python 模型与 JSON Schema / TS 客户端发生漂移 | 跨语言消费失败或静默丢字段 | Phase 0 冻结 5 份 `schemas/*.v1.json` 与 8 组黄金向量；CI 中 Python `pytest` 与 TS `vitest` 双向校验同一份向量文件 |
| 外部写回后目标被第三方工具修改导致恢复破坏现场 | 丢失人工或外部系统变更 | `WritebackReconciler` 严格比对 `pre_target_digest` 与 `post_target_digest`；出现第三种摘要一律转 `CONFLICT_HELD` 保留现场，绝不盲目覆盖 |
| 沙箱在不同 OS（macOS 开发机 vs Linux CI）能力不一致 | 测试绿灯但生产隔离不足 | 强制 `SandboxRunner` 能力声明协议（I6）；明确区分开发最小隔离配置与生产强隔离配置，缺失所需能力时显式拒绝而非静默放行 |
| 解锁 `be.*` 改动 `checks.ts` 与 `apps/docs/` 误伤既有 32 个 FE 条目 | v0.2.0 质量基线退化 | 保留全套 v0.2.0 门禁（`lint`、`test`、`test:negative`、`api:check`、`verify:release`、`test:consumers`、`test:e2e`、`test:agent-replay`）与 `be.example-queue` 404 负例作为必过门禁 |
| 双工具链（Node 22 + Python 3.12）拖慢 CI | PR 反馈变慢 | `.github/workflows/ci.yml` 保持路径过滤与 `uv` 缓存；`backend-python` 与前端包构建并行执行，仅在 `release` 汇总阶段汇合 |

### 7.2 版本与治理规范

- **版本号**：Wave 2a 首个发布目标为 Ancrel Catalog release **`0.3.0`**；Python 三包（`ancrel-task-runtime`、`ancrel-rsi-kernel`、`ancrel-rsi-studio-template`）初始版本均为 **`0.3.0`**，`stability: "experimental"`。前端四包若无功能变更则保持 `0.2.0`（或随 release 策略按 Changesets 演进，由 `registry/<id>.json` 的 `package.version` 诚实记录各自精确版本）。
- **出处与权利门禁**：
  - `be.task-runtime` 与 `be.rsi-kernel`：`provenance.mode = "extracted"`、`origin = "rule-studio"`、`commit = "cf2c47642e0bffc8fc52cf955dc34150a9cfa69e"`、`rights = "org-internal; approved-by=owner; ref=item-27"`。
  - `be.rsi-studio-template`：`provenance.mode = "original"`、`origin = "ancrel"`、`references[]` 引用 `rule-studio` @ `cf2c47642e0bffc8fc52cf955dc34150a9cfa69e` 的架构文档与协议设计。
- **ADR 配套落地（Phase 0）**：
  - `content/adr/0007-rsi-wire-protocol-and-cli-envelope.md`（记录 `ancrel.cli.v1` 与 `schemas/rsi-*.v1.json` 冻结契约）
  - `content/adr/0008-single-node-durable-profile-and-ha-gate.md`（记录 D1/D3 单机耐久档案与 v0.4 HA 证据门槛）
  - `content/adr/0009-catalog-backend-unlock-and-template-distribution.md`（记录 D5/D6 与双读目录 `be.*` 解锁规则）
  - 同时发布产品侧设计摘要 `content/rfc/0002-backend-and-rsi-template.mdx`（遵循 RFC-0001 §3.4 第 4 条，关联 3 个 `be.*` itemId 与 `0.3.0` release）。

---

## 8. 与审计报告及 RFC-0001 的对应索引

| 本 RFC 章节 | 依据来源 |
|---|---|
| §1 背景与三平面架构 | **[B]** §1–§2、§4“宿主模板的实例化边界”；RFC-0001 §1.2 I2 |
| §2 核心不变量 I1–I12 | **[B]** §2.1–§2.7 行为不变量 + §3 全部 8 条高可用/并发/安全/耦合缺口；RFC-0001 §1.2 I1–I7 |
| §3 线路协议与 `ancrel.cli.v1` | **[B]** §2.3、§2.6、§5 末段“互操作应冻结在线路上”；`skills/ancrel/SKILL.md` exit code 2 |
| §4 Wave 2a 三包与 SPI 设计 | **[B]** §4 四层提取清单与 4 组实例化接口；`packages/backend/python/README.md` |
| §5 Catalog / Docs / CI 升级 | **[B]** §5 Polyglot 阻塞清单；实核 `tooling/catalog/src/{model,schemas,verify/checks,publish/*}.ts`、`apps/docs/**`、`.github/workflows/ci.yml` |
| §6 Owner 决策门 D1–D6 | **[B]** §6 六个架构分叉与测试证据索引 |
