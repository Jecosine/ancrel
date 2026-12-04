# RFC-0003 Owner 决策简报 · Ancrel Wave 3 (v0.4-alpha → v0.4.0)

> **2 分钟决策摘要** · 2026-12-05 · 完整架构规范见 [`docs/rfcs/0003-ancrel-generalized-rsi-and-solver-platform.md`](../docs/rfcs/0003-ancrel-generalized-rsi-and-solver-platform.md) · 并行执行计划见 [`docs/plans/wave3-generalized-rsi-execution-plan.md`](../docs/plans/wave3-generalized-rsi-execution-plan.md)

## 1. 战略目标：从强 L1 控制面，升级为求解器就绪的通用宏观 RSI 平台

Ancrel v0.3.0 已跑通强 L1（L1.5）受控变更闭环（35 个公开条目、I1–I12 与 F1–F8 全绿）。Wave 3（**v0.4**）沿 **Route 1（双原型验证 + 通用宏观进化层）** 演进：

- **Prompt Studio（`be.rsi-studio-template`）保持轻量参考 Demo**：仅用约 300 行适配器胶水升级真实 L2 同预算盲测，让任何工程师 **15 分钟读懂并跑通**全链路；
- **Solver Starter（`be.rsi-solver-starter`）作为异构泛化牵引与开箱骨架**：把求解器最痛的六大宏观难题——**防篡改代码写域、Tier-0 数学硬否决短路、多目标 Pareto / MAP-Elites 档案、Fail-Closed 容器强沙箱、物理隔离封存集、无锁远程写回**——全部沉入平台，让求解器工程师只专注领域启发式、可行性校验器与基准集。

### 四正交平面宏观架构与双示例协同

```mermaid
flowchart TB
    subgraph P4["Plane 4 · 领域包与人机入口"]
        PS["Prompt Studio Demo\n(15-min 参考 + 同预算 L2 盲测)"]
        SS["Solver Starter Kit (be.rsi-solver-starter)\n(合成调度/装箱求解器 + 可行性校验 + 原生 CLI 范例)"]
        MEM["v0.5 兼容预留\nMemory Studio (StatefulScenario + RolloutAdapter)"]
        UI["Ancrel FE 控制台 + ancrel.cli.v1 HTTP CLI"]
    end

    subgraph P3["Plane 3 · 通用进化引擎 (be.rsi-evolution)"]
        EV["EvolutionLoop · BudgetController · ModelProvider SPI\nLineageParetoArchive · MapElitesArchive · FairBudgetBenchmarkHarness"]
    end

    subgraph P2["Plane 2 · 独立验证、硬否决漏斗与强隔离"]
        VR["ScopedCodeOntologyAdapter (不可变校验器 SHA-256 锁定)\nCascadeEvaluator (Tier 0 否决 -> Tier 1 画像 -> Tier 2 SealedHoldout)\nContainerSandboxRunner (Docker/Podman · Fail-Closed 503)"]
    end

    subgraph P1["Plane 1 · 控制面与耐久运行时 (be.rsi-kernel + be.task-runtime)"]
        CT["I1–I12 全保留 · Unified CommandHandler · Lease/Fence · SSE\n锁解耦 3-TX WritebackJournal (外部 IO 不持 SQLite 写锁)"]
    end

    P4 --> P3 --> P2 --> P1
```

**求解器工程师如何 15 分钟上手 Ancrel**：
1. 先跑 **Prompt Studio Demo**（`ancrel-prompt-studio experiment compare`），看清 CLI 信封、SSE 事件流、同预算四臂盲测、封存裁决与人工审批写回的标准闭环；
2. 再拷贝 **`be.rsi-solver-starter`**，只替换 3 个领域目录：`solver/heuristics/`（可变启发式）、`solver/verifier/`（SHA-256 锁死的不可变数学校验器）与 `benchmarks/`（开发 + 隐藏算例集），立刻自动获得容器强隔离、Tier-0 反例短路、MAP-Elites 多分支保留、预算硬上限与人工审批发布。

---

## 2. 六大架构分叉决策表（D1–D6，请 Owner 拍板）

| 决策 | 推荐方案（Option A） | 备选方案（Option B） | 核心优缺点权衡 | 推荐方案的具体交付物与理由 | 复议触发条件 |
|---|---|---|---|---|---|
| **D1 包拆分** | **独立新库 `be.rsi-evolution`（单向依赖 `be.rsi-kernel`）** | 把进化引擎全部塞进 `be.rsi-kernel` | **A 优**：控制面零 LLM 依赖、安全信任域干净；只需 L1 的宿主零负担。<br>**A 缺**：多 1 个工作区成员与目录条目。<br>**B 缺**：`be.rsi-kernel` 膨胀为大泥球，搜索代码污染控制面。 | 独立包 `ancrel-rsi-evolution` + 目录条目 `be.rsi-evolution`。<br>**理由**：守住 `be.rsi-kernel` 极简高可信内核边界。 | 若出现无法通过公开协议解耦的事务原语，仅下沉最小原语至 kernel，不合并整包。 |
| **D2 求解器沙箱引擎** | **OCI 容器（Docker / rootless Podman，Fail-Closed 返 `503`）+ 可插拔微虚拟机 SPI** | 仅进程组限制（`SubprocessSandboxRunner`）+ AST 检查 | **A 优**：真正落地的断网/只读/内存/CPU/PID 硬隔离，支持任意语言求解器；实测本机 Docker daemon 未启时可验证真实握手与 `503` 拒放。<br>**A 缺**：本机跑完整容器测试需启动 Docker/OrbStack/Colima。<br>**B 缺**：AST 黑名单可被绕过，不可信代码可打死宿主机。 | `ContainerSandboxRunner`（真实 `info` 握手、`--network=none --read-only` + cgroups 硬限、`503` Fail-Closed）与动态能力矩阵校验。<br>**理由**：执行不可信代码绝不静默降级裸奔。 | 迈向多租户共享集群时，基于同一 `SandboxRunner` SPI 接入 Firecracker / gVisor / E2B。 |
| **D3 求解器骨架选型** | **100% 合成组合优化/调度求解器（Python 主线 + Rust/C++ CLI 桥接范例）** | 纯抽象空壳 `TODO` 模板 | **A 优**：具备真实数学硬约束（容量/分配/确定性）、多目标权衡（gap/耗时/内存）与 MAP-Elites 行为格，CI 每天实跑防腐烂。<br>**A 缺**：需维护约 600–900 行合成求解器与校验器。<br>**B 缺**：无法实证分级漏斗与防篡改效果，沦为纸面接口。 | `be.rsi-solver-starter`（含不可变可行性校验器、开发/封存算例、CLI/Skill、前端控制台与 native CLI 范例）。<br>**理由**：用可运行垂直切片证明求解器开箱体验。 | 第一个真实业务求解器落地后，按需在 `examples/` 补充其他范式（如连续优化/SAT）食谱。 |
| **D4 大模型 Provider 边界** | **协议无关 `ModelProvider` SPI（内置纯 `httpx` OpenAI-compatible + 离线确定性 Stub）** | 直接强绑单一厂商官方 SDK | **A 优**：零重依赖、不锁死厂商、统一 `operation_id` 成本核算与脱敏、CI 零 API Key 100% 确定性复跑。<br>**A 缺**：厂商私有扩展头需用可选参数或独立插件包。<br>**B 缺**：依赖膨胀且把厂商对象泄露进实验日志。 | `ModelProvider` Protocol、`OpenAICompatibleProvider`（接入 `SecretProvider`/`RedactionPolicy`）与 `OfflineStubProvider`。<br>**理由**：保持进化层中立、轻量与可复现。 | 团队广泛需要某厂商非兼容原生特性时，以独立可选插件包提供，不进核心依赖。 |
| **D5 Wave 3 阶段切分** | **两步门控：`v0.4-alpha`（进化核心 + Prompt L2 盲测报告）→ `v0.4.0`（求解器全套平台）** | 一步全量大爆炸交付 | **A 优**：践行“第一笔钱买信息”——先拿同预算四臂盲测数据并验证 API 手感，再扩容器沙箱与求解器骨架，合并回滚半径小。<br>**A 缺**：多一次中期 Gate 3A 评审。<br>**B 缺**：底层接口若需调整将连带返工双模板、Schema 与文档站。 | Milestone 3A（`v0.4-alpha` + 盲测报告）与 Milestone 3B（`v0.4.0` 完整求解器平台与 37 目录项）。<br>**理由**：最快反馈，最小返工。 | 即使 3A 显示短 Prompt 反思净增益有限，仍按计划推进 3B（求解器反例与画像信号远强于短文本），同时据实调整 Prompt 推荐策略。 |
| **D6 记忆系统前瞻钩子** | **现在冻结薄可选协议 `RolloutAdapter` + `StatefulScenario`（零重运行时实现）** | 等 v0.5 做记忆系统时再破坏性改内核 | **A 优**：<80 行纯协议定义，零运维负担，提前锁定“路由撤流 ≠ 外部数据撤回”与“时间线轨迹评估”边界。<br>**A 缺**：需自律禁止在 v0.4 偷跑重实现。<br>**B 缺**：v0.5 接入 Memory Studio 时破坏性改内核与评估器签名。 | `be.rsi-kernel/ports/commit.py` 新增 `RolloutAdapter`、`be.rsi-evolution` 新增 `StatefulScenario` 及类型单测。<br>**理由**：近零成本换取 v0.5 零破坏演进。 | v0.5 Memory Studio 真实原型落地时，按 `v1` 增量兼容原则核验是否补充可选字段。 |

---

## 3. 交付清单与 Stage 4 验收底线

### Milestone 3A（`v0.4-alpha` · 买信息门控）
- [ ] `schemas/rsi-evolution.v1.json` + `schemas/cli-envelope.v1.json` 增量错误码 + 黄金向量 `09`/`12`（既有 5 份 `v1` Schema 100% 兼容）。
- [ ] `be.rsi-evolution` 核心：`EvolutionLoop`、`BudgetController`、`ModelProvider`（OpenAI-compatible + OfflineStub）、`LineageParetoArchive`、`ReflectiveDiffMutator`、`SealedHoldoutEvaluator`、`FairBudgetBenchmarkHarness`。
- [ ] Prompt Studio 轻量 L2 升级（消除 `sessions[session].candidate` 耦合，新增 `experiment run/status/archive/compare` CLI）+ 产出同预算四臂盲测报告 `research/experiments/prompt-studio-l2-blind-test.md`。

### Milestone 3B（`v0.4.0` · 求解器就绪平台）
- [ ] `be.rsi-kernel` 加固：锁解耦 3-TX `WritebackJournal`（外部 I/O 全移出 SQLite 写锁）、可配置层级 `EvalGate`、Fail-Closed `ContainerSandboxRunner`、薄 `RolloutAdapter` 钩子。
- [ ] `be.rsi-evolution` 求解器扩展：`ScopedCodeOntologyAdapter`（不可变校验器锁定 + AST 预检）、`CascadeEvaluator`（Tier-0 硬否决短路 + `MetricVector` + `StatefulScenario` 钩子）、`MapElitesArchive`、`ProfileGuidedCodeMutator`、`ParameterTuningMutator`。
- [ ] `be.rsi-solver-starter`：100% 合成调度/装箱求解器 + 不可变数学可行性校验器 + `ancrel-solver-starter` 纯 HTTP CLI / `SKILL.md` + 前端控制台 + Rust/C++ CLI 桥接范例。
- [ ] 目录与文档站升级至 **37 个公开条目**（32 `fe.*` + 5 `be.*`），12 组黄金向量 Python/TS 双向全绿，CI 支持真实容器隔离测试。

### Stage 4 独立验收强制门槛（F1–F8 零回归 + F9–F14 新矩阵）
- [ ] **F9 不可变校验器防篡改**：改写 `solver/verifier/**` / `benchmarks/**` / 路径穿越 / 禁用 import 在入草稿与评估前被拦截（`409 IMMUTABLE_PATH_VIOLATION`）。
- [ ] **F10 Tier-0 硬不变量短路**：任意数学约束违例立即输出 `CounterexampleTrace`、短路 Tier 1/2（显式标 `not_evaluated`）、总 `verdict = failed`。
- [ ] **F11 封存集物理隔离与查询配额**：搜索器零权读取封存样本且反馈/事件中哨兵 0 泄漏；超额查询返 `409 HOLDOUT_QUERY_LIMIT_EXCEEDED`。
- [ ] **F12 容器强沙箱与 Fail-Closed**：健康容器下断网/OOM/超时/超输出全有效；缺失或停机运行时严格返 `503 SANDBOX_CAPABILITY_UNAVAILABLE`，绝不静默降级。
- [ ] **F13 预算耗尽与崩溃恢复**：触顶进入 `budget_exhausted` 冻结前沿；进程强杀重启从检查点恢复且绝不重复计费或超支。
- [ ] **F14 同预算盲测可复现性**：相同种子与预算两次运行四臂盲测，配对差值、置信区间与最终裁决完全一致。
- [ ] **零退化与红线**：无锁写回并发压测零 `SQLITE_BUSY`；F1–F8 全过；32 `fe.*` + 5 `be.*` 目录与双构建一致；`be.example-queue` 仍 `404`；`rule-studio` 零改动且泄漏扫描 0 发现。

---

## 4. Owner 签字确认

请回复以下任一决定以解锁 Milestone 3A（`W3A-0`）：
- **批准全部推荐项**：`Approve D1–D6 as recommended (Option A)` → 立即按 [`wave3-generalized-rsi-execution-plan.md`](../docs/plans/wave3-generalized-rsi-execution-plan.md) 启动 Milestone 3A。
- **局部调整**：标明需要覆盖的决策编号（如 `Approve D1–D5; adjust D6`），架构师同步修订 RFC-0003 与执行计划后再启动。
