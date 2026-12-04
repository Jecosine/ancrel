# Wave 3 通用宏观 RSI 进化平台与求解器支撑执行计划（v0.4-alpha → v0.4.0）

| 字段 | 值 |
|---|---|
| 状态 | **Proposed** · 等待 Owner 批准 RFC-0003 §5 D1–D6 后解锁 Milestone 3A |
| 架构权威 | [`docs/rfcs/0003-ancrel-generalized-rsi-and-solver-platform.md`](../rfcs/0003-ancrel-generalized-rsi-and-solver-platform.md)（下称 **RFC-0003**）；继承 RFC-0001 与 RFC-0002 全部不变量 I1–I12 |
| 决策简报 | [`research/rfc-0003-decision-brief.md`](../../research/rfc-0003-decision-brief.md) |
| 基线版本 | Ancrel v0.3.0（35 个已发布目录条目：32 `fe.*` + 3 `be.*`；122 项 Python 测试与 F1–F8 全绿） |
| 读者 | OB（Stage 3 分派 Astra 6.2 并行 Worker）；Stage 4 独立 Astra 6.2 验收评审 |

---

## 0. 全局执行纪律（每个 Worker 必读）

### 0.1 源仓只读与零泄漏红线
- **严禁触碰** `/Users/jecosine/Projects/jws/rule-studio`（只允许在验收末尾运行只读 `GIT_OPTIONAL_LOCKS=0 git -C /Users/jecosine/Projects/jws/rule-studio status --short` 确认零字节输出）。
- 所有 Wave 3 新增包（`be.rsi-evolution`、`be.rsi-solver-starter`）及示例均为 **100% Ancrel 原创合成（`provenance.mode = "original"`, `origin = "ancrel"`）**，严禁引入任何业务私有数据或历史业务词表。

### 0.2 分支策略、零冲突所有权与锁文件规则
- **集成分支**：`wave3`（从包含 RFC-0003 的 `main` 切出）；Milestone 3A 完成后打内部门控标签 `v0.4.0-alpha.1`；Milestone 3B 验收通过后发布 `v0.4.0`。
- **Worker 分支**：每个 worker 在独立 worktree 分支 `w3/<worker-id>` 开发并合入 `wave3`。
- **所有权门禁**：`W3A-0` 与 `W3B-0` 分别在各自 Phase 0 更新 `tooling/lint/ownership/ownership.json`；任何 PR 合入前必须通过 `pnpm check:ownership <worker-id> --base origin/wave3`。
- **共享清单串行化**：`packages/backend/python/pyproject.toml`、`uv.lock`、各成员 `pyproject.toml`、`schemas/*.v1.json` 及冻结的 `ports/` / `models.py` / `errors.py` 仅由 Phase 0 单一 worker（`W3A-0` 或 `W3B-0`）更新，并行 worker 绝不触碰共享锁文件。

### 0.3 锁定工具链与 FE/BE 边界
- **Python Backend**：Python `3.12` + `uv` workspace（`uv sync --locked`）· Pydantic v2 · FastAPI + Uvicorn + HTTPX · `ruff` · `mypy --strict` · `pytest` + `pytest-asyncio`。
- **JS / TS / Docs**：Node `22.22.0` · pnpm `9.15.0` · Turborepo · Next.js 静态导出 · Playwright · Vitest · Ajv 2020-12。
- **严格前后端分离（RFC-0001 I2）**：`packages/backend/python/**` 零前端源码与 `@ancrel/*` 导入；Prompt Studio 与 Solver Starter 的前端参考控制台分别放在 `examples/be.rsi-studio-template/console/` 与 `examples/be.rsi-solver-starter/console/`，仅通过 HTTP + SSE 与宿主通信。

### 0.4 每个 PR 的完成定义（DoD）
1. `pnpm check:ownership <worker-id> --base origin/wave3` 退出码 `0`；
2. 所属语言工具链全绿（Python: `uv run ruff check . && uv run mypy ... && uv run pytest`；TS/Docs: `pnpm lint && pnpm typecheck && pnpm test`）；
3. 零源仓路径与领域词泄漏：`node tooling/lint/leak/scan.mjs` 零发现；
4. 所有新增或修改的 `catalog/items/be.*.json` 通过 `catalog-descriptor.v1.json` 校验且无 `PENDING` 权利占位。

---

## 1. 两里程碑并行 DAG（Milestone 3A → 门控 → Milestone 3B）

```mermaid
flowchart LR
    subgraph M3A["Milestone 3A · v0.4-alpha（买信息：进化核心 + Prompt L2 盲测报告）"]
        A0["W3A-0 · Phase 0\n冻结 rsi-evolution.v1.json\ncli-envelope 增量错误码\nrsi-evolution 骨架与端口"]
        A1["W3A-1 · Parallel\nbe.rsi-evolution 核心\nEvolutionLoop + BudgetController\nModelProvider + ParetoArchive\nSealedHoldout + FairBudgetHarness"]
        A2["W3A-2 · Parallel\nPrompt Studio 轻量 L2 升级\n去 sessions.candidate 耦合\nexperiment CLI + 盲测实验套件"]
        AG["Gate 3A\n产出 Prompt Studio 同预算四臂盲测报告\n验证 F11/F13/F14 预演 + F1–F8 零回归"]
        A0 --> A1
        A0 --> A2
        A1 --> AG
        A2 --> AG
    end

    subgraph M3B["Milestone 3B · v0.4.0（求解器就绪平台：强隔离 + 分级漏斗 + 无锁写回 + 37 目录项）"]
        B0["W3B-0 · Phase 0\n注册 rsi-solver-starter 工作区\n冻结薄 RolloutAdapter / StatefulScenario\n与 Cascade/ScopedCode 端口"]
        B1["W3B-1 · Parallel\nbe.rsi-kernel 生产加固\n无锁 WritebackJournal (3-TX)\nContainerSandboxRunner (Fail-Closed)\nEvalGate 可配置 tiers + 能力矩阵"]
        B2["W3B-2 · Parallel\nbe.rsi-evolution 求解器组件\nScopedCodeOntologyAdapter\nCascadeEvaluator (HardInvariantVeto)\nMapElitesArchive + CodeMutators"]
        B3["W3B-3 · Parallel\nbe.rsi-solver-starter\n合成调度/装箱求解器 + 不可变校验器\nCLI/Skill + FE 控制台 + 原生 CLI 桥接"]
        B4["W3B-4 · Convergence\nDocs / Catalog (35->37) + 黄金向量 09–12\nConsole 进化视图 + CI 升级 + 泄漏扫描"]
        S4["Stage 4 · 独立 Astra 6.2 验收\nF1–F8 回归 + F9–F14 新故障矩阵\n32 FE + 5 BE 零退化"]
        B0 --> B1
        B0 --> B2
        B0 --> B3
        B1 --> B4
        B2 --> B4
        B3 --> B4
        B4 --> S4
    end

    AG --> B0
```

### v0.4.0 公开目录条目总览（32 `fe.*` + 5 `be.*` = **37 个公开条目**）

| Item ID | Kind | 变更类型 | Package / Import | 负责 Worker |
|---|---|---|---|---|
| `be.task-runtime` | `library` | 兼容升级 v0.4.0 | `ancrel-task-runtime` | 无破坏改动（复用检查点） |
| `be.rsi-kernel` | `library` | 生产加固 v0.4.0 | `ancrel-rsi-kernel` | `W3B-0` / `W3B-1` |
| **`be.rsi-evolution`** | `library` | **Wave 3 新增** | `ancrel-rsi-evolution` (`ancrel_rsi_evolution`) | `W3A-0` / `W3A-1` / `W3B-2` |
| `be.rsi-studio-template` | `service-template` | 轻量 L2 升级 v0.4.0 | `ancrel-rsi-studio-template` | `W3A-2` |
| **`be.rsi-solver-starter`** | `service-template` | **Wave 3 新增** | `ancrel-rsi-solver-starter` (`ancrel_rsi_solver_starter`) | `W3B-0` / `W3B-3` |
| `fe.*`（32 个既有条目） | 保持不变 | 零源码改动 | `@ancrel/{tokens,ui,workspace,client-core}` | Stage 4 全量回归验收 |

---

## 2. 严格互斥文件所有权映射表（Zero Merge Conflicts）

以下映射分两批写入 `tooling/lint/ownership/ownership.json`。每一阶段内并行执行的 worker 路径 **100% 互斥**，彻底消除合并冲突：

```json
{
  "W3A-0": [
    "schemas/rsi-evolution.v1.json",
    "schemas/cli-envelope.v1.json",
    "schemas/golden-vectors/rsi-v1/{09-evolution-experiment-and-budget,12-fair-budget-blind-comparison}.json",
    "packages/backend/python/{pyproject.toml,uv.lock}",
    "packages/backend/python/rsi-evolution/{pyproject.toml,src/ancrel_rsi_evolution/{__init__,models,errors,ports}.py}",
    "tooling/catalog/src/schemas.ts",
    "tooling/lint/ownership/ownership.json",
    "content/adr/0010-evolution-engine-and-model-provider-boundary.md"
  ],
  "W3A-1": [
    "packages/backend/python/rsi-evolution/**",
    "!packages/backend/python/rsi-evolution/pyproject.toml",
    "!packages/backend/python/rsi-evolution/src/ancrel_rsi_evolution/{__init__,models,errors,ports}.py",
    "catalog/items/be.rsi-evolution.json",
    "content/backend/rsi-evolution.mdx",
    "examples/be.rsi-evolution/**"
  ],
  "W3A-2": [
    "packages/backend/python/rsi-studio-template/**",
    "!packages/backend/python/rsi-studio-template/pyproject.toml",
    "examples/be.rsi-studio-template/**",
    "research/experiments/prompt-studio-l2-blind-test.md"
  ],
  "W3B-0": [
    "schemas/golden-vectors/rsi-v1/{10-cascade-tier0-veto-and-metrics,11-archive-pareto-and-map-elites}.json",
    "packages/backend/python/{pyproject.toml,uv.lock}",
    "packages/backend/python/rsi-kernel/{pyproject.toml,src/ancrel_rsi_kernel/{errors.py,ports/commit.py,ports/sandbox.py}}",
    "packages/backend/python/rsi-evolution/src/ancrel_rsi_evolution/{models.py,ports.py}",
    "packages/backend/python/rsi-solver-starter/{pyproject.toml,src/ancrel_rsi_solver_starter/__init__.py}",
    "tooling/lint/ownership/ownership.json",
    "content/adr/{0011-fail-closed-container-sandbox-and-scoped-code-ontology,0012-lock-decoupled-writeback-and-stateful-rollout-hooks}.md"
  ],
  "W3B-1": [
    "packages/backend/python/rsi-kernel/**",
    "!packages/backend/python/rsi-kernel/pyproject.toml",
    "!packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/{errors.py,ports/commit.py,ports/sandbox.py}",
    "content/backend/rsi-kernel.mdx"
  ],
  "W3B-2": [
    "packages/backend/python/rsi-evolution/src/ancrel_rsi_evolution/{code_ontology,cascade,map_elites,code_mutators}.py",
    "packages/backend/python/rsi-evolution/tests/test_{code_ontology,cascade,map_elites,code_mutators}.py"
  ],
  "W3B-3": [
    "packages/backend/python/rsi-solver-starter/**",
    "!packages/backend/python/rsi-solver-starter/pyproject.toml",
    "!packages/backend/python/rsi-solver-starter/src/ancrel_rsi_solver_starter/__init__.py",
    "catalog/items/be.rsi-solver-starter.json",
    "content/backend/rsi-solver-starter.mdx",
    "examples/be.rsi-solver-starter/**"
  ],
  "W3B-4": [
    "apps/docs/**",
    "content/rfc/0003-generalized-rsi-and-solver-platform.mdx",
    "content/index.mdx",
    "skills/ancrel/SKILL.md",
    "tooling/catalog/src/{verify,publish}/**",
    "tooling/catalog/test/**",
    "tooling/lint/leak/scan.mjs",
    "examples/consumers/**",
    ".github/workflows/ci.yml",
    "packages/backend/python/*/ancrel.export.json"
  ]
}
```

> **并行安全机制**：
> - Milestone 3A 中，`W3A-0` 冻结 `schemas/rsi-evolution.v1.json` 与 `ancrel_rsi_evolution/{models,errors,ports}.py` 后，`W3A-1`（进化库）与 `W3A-2`（Prompt Studio L2 Demo）并行开发；待 `W3A-1` 合入 `wave3`，`W3A-2` rebase 并运行真实盲测实验与 `Gate 3A` 验收。
> - Milestone 3B 中，`W3B-0` 冻结 `rsi-kernel` 端口扩展（`RolloutAdapter`、`SandboxCapability.satisfies`）及 `rsi-solver-starter` 骨架后，`W3B-1`（内核加固）、`W3B-2`（求解器进化组件）与 `W3B-3`（Solver Starter）**三路零冲突并行**；三路合入后由 `W3B-4` 收口文档站、黄金向量、导出文件与 CI。

---

## 3. Milestone 3A（`v0.4-alpha`）：进化核心 + Prompt Studio 同预算 L2 盲测

### 3.1 `W3A-0`（Phase 0 · 契约与工作区骨架，单 Worker）
- **交付清单**：
  1. 新增 `schemas/rsi-evolution.v1.json`（Draft 2020-12，覆盖 `BudgetLimits`、`BudgetUsage`、`MetricVector`、`CascadeTierOutcome`、`CandidateNode`、`ArchiveSnapshot`、`Experiment`、`BlindTestComparison`），在 `tooling/catalog/src/schemas.ts` 注册并验证离线编译通过。
  2. 向后兼容扩充 `schemas/cli-envelope.v1.json` 的 `error.code` 枚举（新增 `IMMUTABLE_PATH_VIOLATION`、`BUDGET_EXHAUSTED`、`HOLDOUT_QUERY_LIMIT_EXCEEDED`、`INVARIANT_VETOED`）。
  3. 落地黄金向量 `09`（实验与预算）与 `12`（四臂同预算盲测对比）。
  4. 更新 `packages/backend/python/pyproject.toml` 注册成员 `rsi-evolution` 并重锁 `uv.lock`；冻结 `ancrel_rsi_evolution/{__init__,models,errors,ports}.py`；更新 `ownership.json` 与 `content/adr/0010`。
- **出口验收**：`pnpm check:ownership W3A-0 --base origin/wave3 && pnpm --filter @ancrel/catalog test && (cd packages/backend/python && uv sync --locked && uv run ruff check . && uv run mypy task-runtime/src rsi-kernel/src rsi-evolution/src rsi-studio-template/src)`。

### 3.2 `W3A-1`（`be.rsi-evolution` 核心引擎）
- **交付清单**：
  1. `providers.py`：`OpenAICompatibleProvider`（纯 `httpx` 实现，通过 `SecretProvider` 解析密钥、自动接入 `RedactionPolicy`、按 `operation_id` 幂等缓存）与 `OfflineStubProvider`（基于固定种子的确定性变异回放，供 CI 零密钥复跑）。
  2. `budget.py`：`BudgetController`（令牌/美元/CPU 秒/墙钟/代数/评测次数硬上限 + 崩溃前预扣账与恢复不超支单测）。
  3. `archive.py`：`LineageParetoArchive`（硬约束过滤 + 多目标支配剪枝 + 失败谱系保留）。
  4. `mutators.py`：`ReflectiveDiffMutator` 与 `CrossoverMutator`（返回结构化 `MutationProposal`）。
  5. `holdout.py`：`SealedFileHoldoutEvaluator` & `SealedProcessHoldoutEvaluator`（独立进程/只读目录隔离、硬限制 `max_queries`、禁止回传样本与逐例轨迹、计算配对差值与 Bootstrap/Wilson 95% 置信区间）。
  6. `loop.py` & `harness.py`：`EvolutionLoop`（作为 `TaskExecutor` 运行在 `be.task-runtime` 之上，支持崩溃检查点恢复与协作取消）与 `FairBudgetBenchmarkHarness`（同模型/同种子/同预算四臂对照：`incumbent` vs `single_shot` vs `best_of_n` vs `reflective_evolution`）。
  7. `export.py`、`catalog/items/be.rsi-evolution.json`、`content/backend/rsi-evolution.mdx` 与 `examples/be.rsi-evolution/`。

### 3.3 `W3A-2`（Prompt Studio 轻量 L2 升级与盲测报告）
- **交付清单**：
  1. 消除 `durable_tasks.py` 中 `self.agent.sessions[session].candidate` 的内部状态窥探，统一改为结构化候选返回。
  2. 保持 Prompt Studio 轻量定位（新增胶水 ≤ 300 LOC）：保留原有 12 例契约冒烟，新增独立的合成多场景开发语料与物理分目录的封存评测语料（覆盖缺字段、多语言、格式扰动与长文本边界）。
  3. 挂载 `experiment run / status / archive / compare` 动词至统一 `CommandHandler` 与纯 HTTP `ancrel-prompt-studio` CLI（保持零 `sqlite3` 导入测试）。
  4. 运行 `FairBudgetBenchmarkHarness` 并输出实测报告 `research/experiments/prompt-studio-l2-blind-test.md`（包含确定性离线基准与可选真实模型对照配置说明、配对置信区间及结论）。

### 3.4 Gate 3A（Milestone 3A → 3B 门控标准）
- [ ] Python 全套单测（原有 122 项 + `rsi-evolution` 与 Prompt L2 新测）全绿，`ruff` & `mypy --strict` 零告警；
- [ ] **F11（封存隔离）**、**F13（预算耗尽安全停机与恢复）**、**F14（同预算盲测可复现）** 在 Prompt Studio 上预演通过；
- [ ] `research/experiments/prompt-studio-l2-blind-test.md` 已产出并经审阅确认 `EvolutionLoop` / `Archive` / `BudgetController` API 手感无硬伤。

---

## 4. Milestone 3B（`v0.4.0`）：求解器就绪平台、强沙箱与全站收口

### 4.1 `W3B-0`（Phase 0 · 求解器契约、前瞻钩子与工作区注册，单 Worker）
- **交付清单**：
  1. 在 `packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/commit.py` 冻结薄可选协议 `RolloutAdapter`、`ShadowReport`、`RolloutState`（D6，零重实现）。
  2. 在 `packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/sandbox.py` 补充 `SandboxCapability.satisfies(required)` 规范语义；在 `errors.py` 新增 `ImmutablePathViolationError`、`BudgetExhaustedError` 等内核对齐错误类。
  3. 在 `packages/backend/python/rsi-evolution/src/ancrel_rsi_evolution/ports.py` 冻结 `StatefulScenario`（D6）与 `CascadeEvaluator` / `ScopedCodeOntologyAdapter` 协议。
  4. 落地黄金向量 `10`（Tier-0 硬否决短路）与 `11`（Pareto & MAP-Elites 快照）；在 `packages/backend/python/pyproject.toml` 注册 `rsi-solver-starter` 并重锁 `uv.lock`；写入 `content/adr/0011`、`0012` 并更新 `ownership.json`。

### 4.2 `W3B-1`（`be.rsi-kernel` 生产级加固）
- **交付清单**：
  1. **无锁外部写回重构（`writeback.py`）**：将 `_apply()`、`_settle()` 与 `revert_external()` 中的 `apply_conditional` / `verify_applied` / `inspect_target` / `revert_external` 全部移出 SQLite `BEGIN IMMEDIATE` 写事务，仅在亚毫秒级短事务内读写 `journals` 状态；新增并发测试注入一个耗时 500ms 的慢远程 `CommitAdapter`，断言写回期间另一并发 Scope 的草稿写入与心跳 **零 `database is locked` 且尾延迟 < 50ms**，同时完整重跑 F6 崩溃对账与 `CONFLICT_HELD`。
  2. **可配置评估层级（`evaluation.py`）**：`EvalGate` 支持可选 `tier_order: tuple[str, ...] = DEFAULT_TIERS`，既 100% 兼容 v0.3 的 3 层 Prompt 评估，也原生支持 Solver 的 `("tier0_invariants", "tier1_dev_benchmark", "tier2_sealed_holdout")`。
  3. **Fail-Closed OCI 容器沙箱（`sandbox.py`）**：实现 `ContainerSandboxRunner`（支持 `docker` / rootless `podman` 自动探测，启动时真实执行 `info` 握手，强制 `--network=none --read-only --tmpfs --cap-drop=ALL --security-opt=no-new-privileges:true --user 65534:65534 --cpus --memory --memory-swap --pids-limit`，叠加墙钟与输出字节强杀）；当节点缺少健康容器运行时，任何 `os_isolation=True` 或 `network_policy="deny"` 请求严格抛出 `SandboxCapabilityUnavailableError`（HTTP `503`）。同步修复 `EvaluationTasks.requirements()` 为基于 `declared_capabilities().satisfies(req)` 的动态比较。
  4. 补充 `RolloutAdapter` 内存桩类型与契约测试。

### 4.3 `W3B-2`（`be.rsi-evolution` 求解器专用能力）
- **交付清单**：
  1. `code_ontology.py`：`ScopedCodeOntologyAdapter`（`mutable_globs` vs `immutable_globs` 白黑名单、`immutable_manifest_sha256` 校验、路径穿越与符号链接拦截、AST 语法与禁用 import/调用预检、确定性多文件 Unified Diff）。
  2. `cascade.py`：`CascadeEvaluator`（Tier-0 数学硬否决短路 + `CounterexampleTrace` 收集 + 高层显式标为 `not_evaluated`；Tier-1 开发集多目标 `MetricVector` 与瓶颈/超时画像；Tier-2 转发至隔离 `SealedHoldoutEvaluator`；支持 `StatefulScenario` 可选钩子）。
  3. `map_elites.py`：`MapElitesArchive`（用户自定义多维离散/分桶行为描述符网格、格内精英替换、多样化父代采样、与 `ArchiveSnapshot` 序列化一致）。
  4. `code_mutators.py`：`ProfileGuidedCodeMutator`（注入瓶颈函数与反例轨迹）与 `ParameterTuningMutator`（无 LLM 成本的参数搜索算子）。

### 4.4 `W3B-3`（`be.rsi-solver-starter` 求解器参考骨架）
- **交付清单**：
  1. **100% 合成组合优化求解器**：带容量约束的作业调度 / 多维装箱问题（`solver/heuristics/scheduler.py` 可变；`solver/verifier/feasibility.py` 数学可行性硬校验器与 `benchmarks/` 摘要锁定不可变）。
  2. **多目标与行为描述符配置**：Tier 0 验证全任务分配、机器容量守恒、无冲突与确定性种子；Tier 1 评估 `optimality_gap`（对比已知下界）、`solve_time_ms`、`peak_memory_mb` 并输出超时热点；MAP-Elites 按 `runtime_bucket × search_family` 划格。
  3. **完整宿主与控制面**：FastAPI + SSE 宿主、`ancrel-solver-starter` 纯 HTTP CLI（`ancrel.cli.v1` + 零 `sqlite3` 导入单测）、包内与示例逐字节一致的 `SKILL.md`。
  4. **开发与生产双运行档**：默认强制要求 `ContainerSandboxRunner`（无容器守护进程时诚实返回 `503`）；另提供显式标记 `dev_trusted_local` 调试开关（仅限合成代码单测，强制 `trust_level = "untrusted"` 阻断严格发布）。
  5. **外部语言求解器范例**：`examples/be.rsi-solver-starter/native_cli_wrapper/` 演示如何将 Rust/C++ 编译产出的可执行二进制接入同一 `CascadeEvaluator` 与 `ContainerSandboxRunner`。
  6. **前端参考控制台**：`examples/be.rsi-solver-starter/console/`（独立于 `packages/backend/`，直接组合 `@ancrel/workspace` 的 `WorkspaceShell` + `DataTable` + `UnifiedDiffBlock` + `EventList` 呈现 Pareto 前沿、MAP-Elites 行为格与 Tier-0/1/2 漏斗明细）。
  7. 目录元数据与文档：`catalog/items/be.rsi-solver-starter.json`、`content/backend/rsi-solver-starter.mdx`、`examples/be.rsi-solver-starter/{walkthrough.sh,expected.md,SKILL.md}`。

### 4.5 `W3B-4`（文档站、目录 35→37、黄金向量与 CI 收口）
- **交付清单**：
  1. 更新 `tooling/catalog/src/verify/checks.ts`：`release >= 0.4.0` 时后端公开条目下限断言升至 `>= 5`（总条目 `>= 37`），保留 `fe >= 32` 与 `be.example-queue` 404 负例；补充 TS 与 Python 对黄金向量 `09`–`12` 的双向校验。
  2. 更新 `examples/be.rsi-studio-template/console/` 增加实验记录与盲测结果面板（仅复用既有 `@ancrel/*` 组件，零修改前端核心包）。
  3. 更新 `apps/docs/`（无需大改架构，新增 `content/rfc/0003-generalized-rsi-and-solver-platform.mdx`、更新 `content/index.mdx`、升级 `apps/docs/e2e/docs.spec.ts` 动态断言 `>= 37` 并覆盖 `/docs/backend/rsi-evolution/` 与 `/docs/backend/rsi-solver-starter/`）。
  4. 生成全部 5 个真实 `packages/backend/python/*/ancrel.export.json` 并校验与 `pyproject.toml` 版本一致。
  5. 扩展 `tooling/lint/leak/scan.mjs` 覆盖新增 2 包；升级 `.github/workflows/ci.yml`（`ANCREL_RELEASE=0.4.0`，Python 作业覆盖全部 5 个成员包，并在具备 Docker 的 Linux CI runner 上执行真实 `ContainerSandboxRunner` 集成测试 F12）。

---

## 5. Stage 4 独立 Astra 6.2 验收矩阵（F1–F8 回归 + F9–F14 新矩阵）

Stage 4 由未参与编码的独立审查者执行。**全部条目逐项实测通过**方可签发 Ancrel `v0.4.0`。

### 5.1 新增故障注入与对抗验收矩阵（F9–F14）

| 编号 | 故障 / 对抗场景 | 注入方法 | 预期可观测结果（必须全部满足） |
|---|---|---|---|
| **F9** | 不可变校验器篡改拦截 | 构造恶意变异候选：① 直接修改 `solver/verifier/feasibility.py`；② 修改 `benchmarks/` 算例；③ 注入 `../verifier` 路径穿越或符号链接；④ 在启发式中插入 `import subprocess` / `eval()` | ①–③ 在进入 `DraftStore` 与评估前即被 `ScopedCodeOntologyAdapter` 拦截，返回 `409 IMMUTABLE_PATH_VIOLATION`（CLI exit `1`），不产生新草稿版本；④ 被 AST 安全预检拦截并记录结构化诊断，零沙箱启动 |
| **F10** | Tier-0 硬不变量一票否决短路 | 注入违反容量守恒或产生非确定性随机结果的求解器候选，运行 `CascadeEvaluator`（附带计时埋点检查 Tier 1/2 是否被调用） | Tier 0 捕获违例并输出结构化 `CounterexampleTrace`；总 `verdict = "failed"`；Tier 1 与 Tier 2 **零执行**且在报告中显式标记 `short_circuited = true`、`verdict = "not_evaluated"`（含 `short_circuited_by_tier0_veto`）；严格发布策略硬拒绝 |
| **F11** | 封存集物理隔离与查询配额 | ① 以搜索器/变异器运行身份尝试访问封存目录或从反馈日志/事件流中检索隐藏算例哨兵字符串；② 同一实验超过 `max_queries` 重复查询 Tier 2 | ① 权限拒绝且所有反馈、事件、Archive 节点中封存样本哨兵出现次数为 `0`；② 超额查询返回 `409 HOLDOUT_QUERY_LIMIT_EXCEEDED`；正常调用仅返回聚合 `verdict` + 配对置信区间 |
| **F12** | 容器强沙箱资源/断网与 Fail-Closed | ① 在健康 Docker/Podman 环境运行恶意求解器（尝试外连 DNS/HTTP、超内存分配、死循环超时、爆刷 stdout）；② 在停止守护进程或指向无效 socket 的节点请求 `os_isolation=True` / `network_policy="deny"` | ① 外联失败、OOM 被容器 cgroups 强杀（宿主机零影响）、超时返回 `124` 且容器被清理、超输出返回 `125`；② 立即返回 HTTP `503` / CLI exit `1` / `SANDBOX_CAPABILITY_UNAVAILABLE`，**绝不静默降级为普通子进程** |
| **F13** | 预算耗尽安全停机与崩溃恢复 | ① 设置极小预算（如 `max_evaluations=4` 或 `max_cost_usd=0.05`）运行 `EvolutionLoop`；② 在第 2 代评估完成后强杀宿主进程并重启续跑 | ① 触达预算上限后立即停止生成新候选，进入 `budget_exhausted` 终态并完整保留已产出 Pareto/MAP-Elites 前沿；② 重启后从 `checkpoint_ref` 恢复，已完成的 `operation_id` 不重复调用模型或计费，总消耗严格 `<= budget_limits` |
| **F14** | 同预算公平盲测可复现性 | 固定随机种子与预算，使用 `OfflineStubProvider` 连续两次运行 `FairBudgetBenchmarkHarness`（四臂：`incumbent`, `single_shot`, `best_of_n`, `reflective_evolution`） | 四条实验臂在开发与搜索阶段受完全相同的预算上界约束；两次运行的 `BlindTestComparison` 产物逐项数值与配对置信区间完全一致，明确输出 `promote_reflective / keep_cheaper_baseline / inconclusive_need_more_samples` 裁决 |

### 5.2 锁解耦写回、既有不变量与全目录回归门禁

- [ ] **无锁写回专项验证**：使用 500ms 延迟的模拟远程 `CommitAdapter` 执行发布期间，并发读写另一 Scope 草稿与任务心跳零 `SQLITE_BUSY`；随后完整复跑 **F1–F8** 全部通过（尤其是 F6 崩溃对账与 `CONFLICT_HELD`）。
- [ ] **37 项目录与 32 项 FE 零退化**：`registry.json` 包含 32 `fe.*` + 5 `be.*`（共 37 项）；`be.example-queue` 仍严格返回 `404`；`pnpm test:consumers`、`pnpm api:check`、`pnpm test:e2e`、`pnpm test:agent-replay` 与双构建字节确定性全绿。
- [ ] **12 组跨语言黄金向量双向全绿**：Python `pytest` 与 TS `Ajv2020` / `@ancrel/client-core` 消费 `schemas/golden-vectors/rsi-v1/01–12` 全部通过。
- [ ] **只读源仓与零泄漏**：`GIT_OPTIONAL_LOCKS=0 git -C /Users/jecosine/Projects/jws/rule-studio status --short` 输出为空；`node tooling/lint/leak/scan.mjs` 0 发现。
