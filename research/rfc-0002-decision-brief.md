# RFC-0002 Owner 决策简报 · Ancrel Wave 2 (v0.3.0)

> **2 分钟决策摘要** · 2026-12-02 · 完整规范见 [`docs/rfcs/0002-ancrel-backend-and-rsi-template.md`](../docs/rfcs/0002-ancrel-backend-and-rsi-template.md) · 并行执行计划见 [`docs/plans/wave2-backend-rsi-execution-plan.md`](../docs/plans/wave2-backend-rsi-execution-plan.md)

## 1. 战略目标：从单一产品到组织级 RSI 系统模板

Ancrel v0.2.0 已交付前端工作台（32 个 `fe.*` 条目 + 双读文档站）。Wave 2（**v0.3.0**）完成拼图的另一半：把 `rule-studio` 经实践验证的 **“Agent 经 CLI/受限工具安全修改宿主本体”** 闭环提纯为**领域无关的组织级 RSI（Recursive Self-Improvement）架构模板**，并正式解锁 Ancrel 双读目录与文档站的真实 `be.*` 后端产品线。

### 三平面架构与 4 适配器插槽

```mermaid
flowchart LR
    subgraph FE["Human Control Plane (Ancrel FE v0.2.0)"]
        H["WorkspaceShell · DataTable\nUnifiedDiffBlock · EventList\nTranscript · ChatComposer\n+ @ancrel/client-core"]
    end

    subgraph CLI["Agent Control Plane"]
        A["External Agent / SKILL.md\n-> Host CLI (ancrel.cli.v1, exit 0/1/2)\n+ In-Trust Scoped MCP"]
    end

    subgraph WIRE["Frozen Wire Contracts"]
        W["OpenAPI 3.1 + schemas/rsi-*.v1.json\n+ SSE Cursor Protocol\n+ 8 Cross-Language Golden Vectors"]
    end

    subgraph BE["Backend RSI Engine (Python 3.12 + uv)"]
        K["Unified CommandHandler\nbe.rsi-kernel + be.task-runtime\n(SQLite WAL · Lease/Fence · Draft CAS\nEvalGate · HITL · WritebackJournal)"]
        P["4 Domain Adapter SPIs\n1. OntologyAdapter\n2. EvidenceAdapter & Evaluator\n3. DomainVerbPlugin\n4. CommitAdapter & ApprovalPolicy"]
        K --> P
    end

    H --> W
    A --> W
    W --> K
```

**新产品如何接入（零内核分叉）**：任何新 Studio 只需实现 **4 组领域适配器**，即可直接继承 Ancrel 前端工作台、统一 CLI/MCP 控制面、可恢复长任务引擎、草稿乐观锁、评估门禁与崩溃安全写回：

| 适配器插槽 | Prompt Studio（v0.3.0 合成蓝图） | Policy Studio | Workflow Studio | Eval Studio |
|---|---|---|---|---|
| `OntologyAdapter` | Prompt 模板 + 变量/评分 YAML | 策略规则集 | DAG 拓扑与节点配置 | 数据集 Manifest + 评分器 |
| `EvidenceAdapter / Evaluator` | 12 条合成样例 3 层回放 | 历史审计决策重算 | 合成 DAG 干跑 | 标注一致性与置信检定 |
| `DomainVerbPlugin` | `prompt.inspect_rubric` 等 | `policy.simulate_hit` 等 | `workflow.validate_dag` 等 | `eval.compare_rubric` 等 |
| `CommitAdapter / ApprovalPolicy` | 条件写回本地工作区 YAML | 发布至策略注册表 | 切换活动工作流版本 | 锁定基准发布版本 |

---

## 2. 六大架构分叉决策表（D1–D6，请 Owner 拍板）

| 决策 | 推荐方案（Option A） | 备选方案 | 核心取舍（基于 Rule Studio 证据） | 推荐方案的具体交付物与理由 | 复议触发条件 |
|---|---|---|---|---|---|
| **D1 交付形态** | **线路契约优先 + Python 库 SDK + 同进程 HTTP 参考宿主** | 独立控制面 Sidecar / 中心化微服务 | **A 优**：状态变更与事件落库共处同一本地事务，零跨服务分布式提交，本机与单节点极轻；线路先行不锁死未来。<br>**A 缺**：跨多语言宿主共享全局队列需后续独立服务化。<br>**B 缺**：引入跨服务 Outbox/网络分区与双倍运维，现阶段过重。 | `ancrel-task-runtime`、`ancrel-rsi-kernel`（PyPI 库）+ `ancrel-rsi-studio-template`（同进程 FastAPI 宿主）。<br>**理由**：以最低运维摩擦验证完整事务不变量。 | 出现第二个非 Python 宿主需要共享同一任务队列、凭据库或全局配额时，按同一 `schemas/rsi-*.v1.json` 孵化独立服务。 |
| **D2 CLI / MCP 传输边界** | **API-First（CLI 走 HTTP `ancrel.cli.v1`）+ HTTP/CLI/嵌入式 MCP 共享同一 `CommandHandler`** | CLI/MCP 直连本地 SQLite 与产物目录 | **A 优**：`rule-studio` 已证纯 HTTP CLI 零存储耦合；统一 `CommandHandler` 保证三入口鉴权、乐观锁、幂等与审计完全等价。<br>**A 缺**：CLI 需要宿主 HTTP 进程在线。<br>**B 缺**：把 DB 锁、迁移和凭据暴露给不可信 Agent 环境，极易形成三套漂移校验。 | `CommandRouter`/`CommandHandler`、零 `sqlite3` 导入的 `ancrel-prompt-studio` CLI、会话 token 约束的 `HostToolGateway` 及三入口等价测试。<br>**理由**：消除安全边界与幂等语义分裂。 | 若确需无服务只读离线检查，仅开放公开只读快照读取，所有写动词仍强制走受控 `CommandHandler`。 |
| **D3 存储与 HA 策略** | **SQLite-First 可插拔端口（Single-Node Durable Profile 默认；Multi-Node HA 延至 v0.4 证据门禁）** | Day-1 强制 Postgres + S3 + Redis HA | **A 优**：继承 SQLite WAL + 部分唯一索引成熟语义并彻底移除热路径 DDL；零外部中间件 3 秒起跑；抽象端口确保升级 HA 不重写内核。<br>**A 缺**：单机写者串行，不支持多节点水平扩缩（文档诚实明示）。<br>**B 缺**：无真实多节点负载与故障切换证据前易交付“纸面 HA”。 | `TaskStore`/`EventLog`/`ArtifactStore`/`EventNotifier` 抽象端口 + 零热路径 DDL 的 SQLite WAL 适配器 + 原子 staging 产物卷。<br>**理由**：诚实工程纪律，绝不虚标 HA。 | 任一下游需要多副本无中断或超出单库写 SLO 时，在 v0.4 交付 Postgres+S3+Redis 适配器及双节点 failover + p95/p99 实测报告。 |
| **D4 Agent 运行时与工具边界** | **拆分 `AgentExecutor`（会话/交付/对账）与 `HostToolGateway`（受限宿主动词）双端口 + 能力握手** | 单一统一工具/协议抽象层 | **A 优**：适配 Offline/ACP/Codex 等差异巨大的运行时，保留原生 HITL 提问、协作中断与 `delivery_unknown` 对账，同时锁死宿主工具安全边界。<br>**A 缺**：比单一接口多一组端口定义。<br>**B 缺**：取最小公分母丢失关键交互能力或塞满供应商特判。 | `AgentExecutor`（含 `ExecutorCapabilities` + `reconcile_operation`）与 `HostToolGateway`（会话级 capability token）双端口 + 离线/断连对账测试。<br>**理由**：兼顾宿主安全与多供应商弹性。 | 若行业出现所有目标 Agent 原生统一且覆盖续连/中断/未知交付对账的标准协议，再收敛适配层。 |
| **D5 模板分发形态** | **版本化核心 SDK + 100% 合成可运行参考蓝图（Prompt Studio + 4 适配器）** | Copier / Cookiecutter 代码生成脚手架 | **A 优**：核心状态机与安全修复随 `uv update` 统一升级，蓝图在 CI 中持续编译不腐烂。<br>**A 缺**：新项目需仿照蓝图编写约 200–400 行薄适配器。<br>**B 缺**：生成后即分叉，修复竞态/写回漏洞需人工向全组织发补丁，过早固化风险高。 | 版本化 SDK + 零业务泄漏的 `be.rsi-studio-template`（Prompt Studio + CLI + `examples/` 前端参考控制台）。<br>**理由**：最大化上游长期演进能力。 | 待第二个真实业务宿主（Workflow/Policy Studio）跑通同一 SDK、收敛薄胶水形状后，再于 v0.4+ 叠加轻量初始化生成器。 |
| **D6 Wave 2a (v0.3.0) 范围** | **完整垂直 RSI 最小闭环（`be.task-runtime` + `be.rsi-kernel` + `be.rsi-studio-template` + Catalog/Docs/CI `be.*` 解锁）** | B：仅发 `be.task-runtime`<br>C：全量搬迁 39k LOC | **A 优**：单版本内端到端证明三平面 RSI 闭环与双读目录 `library` + `service-template` 全分支，体量可控（3 个干净 Python 包，4–5 并行 worker）。<br>**B 缺**：只交任务队列无法验证人审、写回与 RSI 模板价值。<br>**C 缺**：拖入 39k LOC 业务耦合与未验证 HA 债，破坏零领域泄漏。 | 3 个公开 `be.*` 条目 + 5 份冻结 Schema + 8 组黄金向量 + `/docs/backend/[slug]` + Python CI 管线 + 32 FE 零退化。<br>**理由**：用最小可控纵切交付可复用的组织级证明。 | 若 Phase 0 后人力紧缩，可在同契约下先发 `be.task-runtime` 为 `0.3.0-alpha.1`，再顺次合入 kernel 与 template 发正式 `0.3.0`。 |

---

## 3. v0.3.0 交付清单与 Stage 4 验收底线

### 核心交付物
- [ ] **线路契约与黄金向量**：`schemas/{cli-envelope,rsi-task,rsi-ontology,rsi-eval,rsi-release}.v1.json` + `schemas/golden-vectors/rsi-v1/`（8 组向量，Python `pytest` + TS `@ancrel/client-core` 双向校验通过）。
- [ ] **3 个公开 Python `be.*` 条目**（Python `3.12` + `uv` workspace，`packages/backend/python/`）：
  - `be.task-runtime`（`ancrel-task-runtime`，`kind: library`，`extracted`，`rights: org-internal; approved-by=owner; ref=item-27`）
  - `be.rsi-kernel`（`ancrel-rsi-kernel`，`kind: library`，`extracted`，`rights: org-internal; approved-by=owner; ref=item-27`）
  - `be.rsi-studio-template`（`ancrel-rsi-studio-template`，`kind: service-template`，`original` + `references[]`，100% 合成 Prompt Studio + `ancrel.cli.v1` CLI + `SKILL.md` + 位于 `examples/be.rsi-studio-template/console/` 的 Ancrel 前端参考控制台）
- [ ] **双读目录、文档站与 CI 解锁**：移除 `checks.ts` 与 E2E 的 32 项硬编码，新增 `/docs/backend/[slug]` 路由与后端 Inspector/Contract 视图，升级 `.github/workflows/ci.yml` 运行 Python 3.12 + `uv` 测试并自动生成验证 `ancrel.export.json`。

### Stage 4 独立验收强制门槛
- [ ] **8 项必跑故障注入全过（F1–F8）**：
  1. **F1** 重复幂等键（同载荷重放原回执 / 异载荷 `409 IDEMPOTENCY_MISMATCH`）
  2. **F2** 过期预览 `409 PREVIEW_EXPIRED` & 已成功预览幂等重放
  3. **F3** 并发 `base_revision` 保存 `409 REVISION_CONFLICT`（禁止省略基线）
  4. **F4** SSE 在终态 `seq` 附近断线重连（`@ancrel/client-core` `subscribe()` 零重复/零漏帧/优雅关闭）
  5. **F5** Worker 崩溃与租约过期回收（旧 worker 复活提交被 `StaleFenceError` 拒绝）
  6. **F6** 外部写回后、DB 提交前注入崩溃（重启后 `WritebackReconciler` 正确对账，遇第三方改动标 `CONFLICT_HELD` 保留现场）
  7. **F7** `not_evaluated` / `untrusted` 门禁（缺失证据绝不等价于通过）
  8. **F8** 沙箱能力不足拒绝调度（`503`）+ 外部绕过修改草稿目录审计捕获 + 合成哨兵零泄漏
- [ ] **v0.2.0 32 个 FE 条目零退化**：全套前端 lint / test / negative / api:check / verify:release / consumers / e2e / agent-replay 全绿，`be.example-queue` 仍严格 `404`，双构建字节完全一致。
- [ ] **源仓只读与零领域泄漏**：`git -C /Users/jecosine/Projects/jws/rule-studio status --short` 零字节输出；`tooling/lint/leak/scan.mjs` 零发现。

---

## 4. Owner 签字确认

请回复以下任一决定以解锁 Phase 0（`W2-0`）：
- **批准全部推荐项**：`Approve D1–D6 as recommended (Option A)` -> 立即按 [`wave2-backend-rsi-execution-plan.md`](../docs/plans/wave2-backend-rsi-execution-plan.md) 启动 Phase 0。
- **局部调整**：标明需要覆盖的编号（例如 `Approve D1–D5 as recommended; change D6 to Option B`），架构师将同步修订 RFC-0002 与执行计划后再启动。
