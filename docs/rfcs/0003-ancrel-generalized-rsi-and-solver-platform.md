# RFC-0003 · Ancrel 通用宏观 RSI 进化平台与求解器（Solver）支撑架构（Wave 3 / v0.4）

| 字段 | 值 |
|---|---|
| 状态 | **Proposed** · 等待 Owner 批准 §5 D1–D6 后解锁 Milestone 3A |
| 作者 | Senior Systems Architect（Ancrel） |
| 日期 | 2026-12-05 |
| 关联 RFC | 延续 [`RFC-0001`](./0001-ob-foundry-ecosystem.md)（前端工作台与双读目录）与 [`RFC-0002`](./0002-ancrel-backend-and-rsi-template.md)（v0.3.0 控制平面、不变量 I1–I12 与 4 组领域 SPI） |
| 执行计划 | [`docs/plans/wave3-generalized-rsi-execution-plan.md`](../plans/wave3-generalized-rsi-execution-plan.md) |
| 决策简报 | [`research/rfc-0003-decision-brief.md`](../../research/rfc-0003-decision-brief.md) |
| 输入依据 | [`research/rsi-frontier-gap-analysis.md`](../../research/rsi-frontier-gap-analysis.md)（强 L1 / L1.5 现状审计与八维缺口评估） |
| 基线版本 | Ancrel v0.3.0（35 个已发布条目：32 个 `fe.*` + 3 个 `be.*`；122 项 Python 测试与 F1–F8 故障注入全绿） |

**一句话结论。** Ancrel v0.3.0 已建成可靠的 **强 L1（L1.5）受控变更底座**，但仍缺少“同预算多候选闭环搜索、独立封存裁决、可执行代码强隔离与多目标进化档案”。Wave 3（**v0.4**）沿 **Route 1（双原型验证 + 通用宏观 RSI 进化层）** 演进：在 **100% 保留 v0.3.0 不变量 I1–I12、既有 5 份 `v1` 线路契约与 35 个目录条目零退化** 的前提下，新增领域无关进化引擎 **`be.rsi-evolution`** 与强隔离/分级漏斗/无锁写回增强，让 **Prompt Studio** 保持为“15 分钟可读可跑”的轻量 L2 盲测参考 Demo，同时交付开箱即用的求解器参考骨架 **`be.rsi-solver-starter`**——让真实求解器工程师只需专注领域启发式、数学可行性校验器与基准集，即可直接复用整套宏观自改进平台。

---

## 1. 宏观定位与设计原则：从 Prompt 示范到通用求解器支撑平台

### 1.1 为什么要走“轻量 Prompt Demo + 异构 Solver 牵引”的双原型路线？

`research/rsi-frontier-gap-analysis.md` 指出，v0.3.0 已经完美回答了“变更由谁提出、评过什么材料、谁批准、崩溃后目标是否一致”，却尚未回答两个决定平台生死的问题：

1. **进化是否真的值钱？** 在相同模型、相同预算下，带失败反馈的闭环反思搜索，能否在**搜索器看不见的封存集**上稳定胜过一次生成（single-shot）与独立多次采样选优（best-of-N）？
2. **宏观内核是否真的领域无关？** 如果只围绕纯文本 Prompt 演进，很容易把“短文本模板、单标量正确率、进程内固定渲染器”写死进内核，一旦遇到需要**执行不可信算法代码、满足严格数学硬约束、权衡多目标性能指标、防范篡改裁判**的真实工程系统（尤其是 **Solver 求解器系统**），架构就会瞬间崩塌。

因此，Wave 3 明确两个参考实现的差异化职责：

- **Prompt Studio（`be.rsi-studio-template`）保持“小而快”的参考 Demo 定位**：adapter 胶水控制在约 300 行以内，新增真实 L2 同预算盲测进化能力，让任何新来的求解器工程师在 **15 分钟内读懂并跑通** SPI、CLI 动词、分层评估、候选档案、封存裁决与人审写回是如何严丝合缝咬合在一起的。
- **Solver Starter（`be.rsi-solver-starter`）作为异构泛化牵引与开箱骨架**：直面求解器系统的全部硬核约束——**受限代码本体（严禁改写校验器）**、**Tier-0 数学可行性硬一票否决**、**多目标 Pareto / MAP-Elites 行为网格**、**Fail-Closed OCI 容器强沙箱**、**物理隔离封存集**与**无锁远程写回**。

### 1.2 通用宏观内核覆盖的四类核心演进原型

Ancrel 的宏观控制面与进化层不绑定任何单一领域，而是围绕 4 类典型可演进目标抽象统一契约：

| 演进目标原型 | 典型代表 | 可变本体形态 | 硬约束（Tier 0） | 多目标优化轴（Tier 1） | 独立裁决（Tier 2）与写回目标 |
|---|---|---|---|---|---|
| **声明式文本 / 策略** | Prompt Studio（v0.4 轻量 Demo）、Policy Studio | Markdown / YAML / 规则表达式包 | 变量完整性、语法合法性、禁止扩权性质 | 准确率、p95 延迟、Token 成本 | 封存集盲测 → 条件写回配置仓库 / 策略注册表 |
| **可执行算法 / 求解器代码** | **Solver Starter（v0.4 核心牵引）**、调度/排程/路由求解器 | 受限目录内的启发式/算子源码（Python 或 CLI 封装的 Rust/C++） | **数学可行性校验（容量/约束/守恒）**、确定性种子、AST 安全检查 | Optimality Gap（最小化）、求解耗时（最小化）、峰值内存（最小化）、可行率（最大化） | 物理隔离隐藏算例集 → 容器强沙箱执行 → Git 分支/PR 或产物库写回 |
| **有状态记忆系统** | Memory Studio（**v0.5 前瞻兼容**） | 记忆提取/压缩策略、检索权重与索引配置 | PII 脱敏、跨租户隔离、不可篡改审计 | 跨轮召回率、重复犯错率、上下文 Token 开销 | 时间线多轮轨迹回放 → Shadow 索引比对 → 灰度切换别名 |
| **工作流编排 DAG** | Workflow Studio（未来扩展） | 节点拓扑、重试/超时与路由参数 | 无环校验、I/O Schema 兼容、预算护栏 | 端到端成功率、吞吐、成本 | 合成/影子 DAG 回放 → 切换活动工作流版本 |

### 1.3 四正交平面端到端架构（4 Orthogonal Planes）

Wave 3 将系统清晰划分为 **4 个正交平面**，严格延续 RFC-0001 的前后端零源码耦合与 RFC-0002 的线路优先互操作原则：

```mermaid
flowchart TB
    subgraph P4["Plane 4 · Target Packs & Developer Extension Surface（领域包与人机控制台）"]
        PS["Prompt Studio Demo\n(be.rsi-studio-template · ~300 LOC glue\n15-min Reference + L2 Blind Test)"]
        SS["Solver Starter Kit\n(be.rsi-solver-starter · Synthetic Optimization Solver\nFeasibility Oracle + Benchmarks)"]
        FUT["Future Target Hooks (v0.5+)\nMemory Studio (StatefulTrajectory + RolloutAdapter)\nPolicy / Workflow Studio"]
        UI["Human Console (examples/*/console)\n@ancrel/ui + @ancrel/workspace + @ancrel/client-core"]
        CLI["Agent CLI (ancrel.cli.v1 · HTTP-only · exit 0/1/2)\nscope / draft / eval / experiment / release"]
    end

    subgraph P3["Plane 3 · Generic Evolution Engine（be.rsi-evolution · 领域无关进化层）"]
        EL["EvolutionLoop\n(Crash-Resumable TaskExecutor on task-runtime)"]
        BC["BudgetController\n(Tokens / USD / CPU-sec / Wall-clock / Generations)"]
        MO["MutationOperator & ModelProvider SPI\n(LLM Reflective / Profile-Guided / Param / Crossover\nOpenAI-compat HTTP + Local + Deterministic Stub)"]
        AR["CandidateArchive\n(LineageParetoArchive · MapElitesArchive)"]
        FB["FairBudgetBenchmarkHarness\n(Incumbent vs Single-Shot vs Best-of-N vs Reflective)"]
        EL --> BC
        EL --> MO
        EL --> AR
        FB --> EL
    end

    subgraph P2["Plane 2 · Independent Verification, Hard-Invariant Funnel & Strong Isolation"]
        CE["CascadeEvaluator (3-Tier Funnel)\nTier 0: HardInvariantVeto (ms, short-circuit)\nTier 1: Dev Benchmark + MetricVector + Bottleneck Profile\nTier 2: SealedHoldoutEvaluator (isolated)"]
        SH["SealedHoldoutEvaluator\n(Separate Credential / Process Boundary\nReturns Sealed Pass/Fail + Paired CI Only)"]
        SB["ContainerSandboxRunner (Fail-Closed)\nOCI Docker/Podman rootless\n--network=none · --read-only · CPU/Mem/PID caps\nMissing Runtime -> 503 SANDBOX_CAPABILITY_UNAVAILABLE"]
        SCO["ScopedCodeOntologyAdapter\n(mutable_globs vs immutable_globs SHA-256 Pin\nAST / Syscall Static Safety Pre-Check)"]
        CE --> SB
        CE --> SH
    end

    subgraph P1["Plane 1 · Control Plane & Durable Runtime（v0.3 Invariants I1–I12）"]
        CH["Unified CommandHandler\n(Auth · Capability · CAS · Idempotency · Redaction · Audit)"]
        KR["be.rsi-kernel\nDraftStore · EvalGate · HITL · Preview\nLock-Decoupled WritebackJournal (TX1 -> External IO -> TX2/TX3)\nThin RolloutAdapter Hook"]
        TR["be.task-runtime\nSQLite WAL · Lease/Fence · Cursor-Resumable SSE · Checkpoints"]
        CH --> KR
        KR --> TR
    end

    PS --> P3
    SS --> P3
    PS --> P2
    SS --> P2
    UI --> CH
    CLI --> CH
    P3 --> P2
    P3 --> P1
    P2 --> P1
```

**不变量保护声明**：
- v0.3.0 的 **I1–I12 全部保持硬不变量**，不因引入进化搜索而放松任何一条安全底线。
- 候选生成与进化循环（Plane 3）**永远只能操作草稿与不可变 Artifact**，严禁持有发布凭证（`human_only` 门禁不变）；任何候选进入生产目标仍必须经由 **冻结 Preview → 人工审批 → 崩溃安全 WritebackJournal**。
- `packages/frontend/**` 与 `packages/backend/**` 继续保持 **零源码导入、零构建依赖**；新增的进化实验对象通过独立向后兼容契约 `schemas/rsi-evolution.v1.json` 暴露给控制台与 CLI。

---

## 2. 面向求解器（Solver）构建者的“开箱即用”宏观支撑契约

求解器工程师在构建自改进求解器时，最痛苦的从来不是写一个启发式函数，而是：**怎么防止模型偷偷改掉校验器骗分？怎么避免花 10 分钟跑完基准才发现第一个约束就不合法？怎么安全执行 AI 生成的 Python/C++ 代码而不把宿主机打死或连外网？怎么同时兼顾“解的质量”与“求解速度”而不丢掉有潜力的中间方案？怎么确保测试集没被模型背题？**

Ancrel v0.4 将上述六大工程难题全部下沉为开箱即用的标准契约，求解器团队只需提供领域逻辑即可获得生产级保障。

### 2.1 `ScopedCodeOntologyAdapter`（受限代码本体适配器）

`ScopedCodeOntologyAdapter` 实现既有 `ancrel_rsi_kernel.ports.OntologyAdapter` 协议，将“多文件代码仓库子集”纳入版本化草稿与确定性 Diff 管理，同时用密码学与静态分析手段彻底封死“候选篡改裁判”的漏洞：

```python
from collections.abc import Mapping, Sequence
from typing import Protocol
from ancrel_rsi_kernel.models import UnifiedDiffPayload
from ancrel_task_runtime.models import JsonObject, Sha256, WireModel


class CodeScopePolicy(WireModel):
    mutable_globs: list[str]            # 例如 ["solver/heuristics/**/*.py"]
    immutable_globs: list[str]          # 例如 ["solver/verifier/**", "benchmarks/**", "policy/**"]
    forbidden_imports: list[str] = [    # 默认静态阻断高危模块（可按领域覆写）
        "subprocess", "socket", "ctypes", "shutil", "urllib", "http", "ftplib", "multiprocessing"
    ]
    forbidden_calls: list[str] = ["eval", "exec", "__import__", "compile", "open"]
    max_file_bytes: int = 256 * 1024
    max_changed_files: int = 16


class ScopedCodeOntologyAdapter:
    """实现 OntologyAdapter，对多文件代码本体施加写域隔离与不可变文件摘要锁定。"""

    def __init__(self, policy: CodeScopePolicy, immutable_manifest_sha256: Sha256) -> None: ...

    def normalize(self, files: Mapping[str, bytes]) -> JsonObject: ...
    def validate(self, payload: JsonObject) -> list[str]: ...
    def compute_digest(self, payload: JsonObject) -> str: ...
    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload: ...
    def serialize(self, payload: JsonObject) -> bytes: ...
    def deserialize(self, data: bytes) -> JsonObject: ...
```

**强制安全防线（在进入 `DraftStore` 与 `CascadeEvaluator` 之前全部触发）**：
1. **不可变文件清单锁定（`immutable_manifest_sha256`）**：初始化 Scope 时，适配器对所有匹配 `immutable_globs` 的文件按路径排序计算 SHA-256 摘要并固化在 `CodeScopePolicy` / `OntologyRevision` 中。任何候选草稿只要修改、删除、重命名或新增落入 `immutable_globs`（或不在 `mutable_globs` 白名单内）的路径，立即返回结构化错误 `IMMUTABLE_PATH_VIOLATION`（HTTP `409` / CLI exit `1`），物理上杜绝候选改写 `solver/verifier/**` 或 `benchmarks/**`。
2. **路径规范化与逃逸阻断**：拒绝任何绝对路径、`..` 路径穿越、空字节文件名或符号链接条目。
3. **内置静态安全预检钩子（AST Pre-Check）**：对所有变更的 `.py` 文件执行 `ast.parse()`（拦截语法错误、零成本省去沙箱启动），遍历 AST 节点检查 `forbidden_imports`（含 `importlib` 动态导入）与 `forbidden_calls`；非 Python 代码（如 Rust/C++ 源码）则强制走可插拔 `StaticSafetyHook` 并在强隔离容器内编译运行。
4. **确定性规范化与 Unified Diff**：统一 LF 换行符、按路径字典序序列化、输出可直接喂给前端 `UnifiedDiffBlock` 的标准多文件统一差异，保证相同代码在任何机器上产生完全一致的 `candidate_digest`。

### 2.2 `CascadeEvaluator`（三级评估漏斗）+ `MetricVector` + `HardInvariantVeto`

v0.3.0 的 `EvalGate`（`packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/evaluation.py`）当前把评估层级硬编码为 `TIERS = ("incremental", "scope_guard", "historical_guard")`，且 `PerCaseOutcome` 只有离散的 `verdict` 和 `violations`，缺少求解器必需的**分级短路机制**与**多目标数值指标向量**。

Wave 3 在**完全兼容 v0.3.0 `schemas/rsi-eval.v1.json`** 的前提下进行两项精准升级：
- `EvalGate.freeze_inputs / summarize / validate_evidence` 新增可选参数 `tier_order: tuple[str, ...] = DEFAULT_TIERS`，默认保持 `("incremental", "scope_guard", "historical_guard")`，既有 122 项测试与 Prompt Studio 冒烟零破坏；求解器宿主传入 `("tier0_invariants", "tier1_dev_benchmark", "tier2_sealed_holdout")`。
- 在 `be.rsi-evolution`（与 `be.rsi-kernel` 协同）提供 **`CascadeEvaluator`**，将昂贵的求解器评测组织为 **毫秒级硬约束筛查 → 秒级开发基准画像 → 物理隔离封存裁决** 的三级漏斗：

```mermaid
flowchart LR
    C["Candidate Artifact\n(ScopedCodeOntology 校验通过)"] --> T0["Tier 0 · Feasibility & Invariants\n(ms · 数学约束 / 确定性种子 / 性质测试)"]
    T0 -->|"任意约束违例\nHardInvariantVeto"| VETO["立即短路终止\nverdict = failed\nTier 1/2 = not_evaluated\n输出 CounterexampleTrace -> 反馈给变异器"]
    T0 -->|"全部硬约束通过"| T1["Tier 1 · Dev Benchmark Suite\n(seconds · 容器沙箱并行回放)\n输出 MetricVector + BottleneckProfile"]
    T1 -->|"未进入 Pareto/MAP-Elites\n或未达晋级门槛"| ARCH["收入 CandidateArchive\n作为父代候选或反思材料"]
    T1 -->|"冻结赢家申请晋级\n(限查询预算)"| T2["Tier 2 · SealedHoldoutEvaluator\n(独立凭据/进程边界 · 零样本泄漏)\n返回 Sealed Pass/Fail + 配对置信区间"]
    T2 -->|"verdict = passed & 统计达标"| PREV["进入冻结 Preview -> 人工审批发布"]
    T2 -->|"未达标 / untrusted / not_evaluated"| HOLD["阻断晋级（保留原版本）"]
```

**核心数据模型与协议**：

```python
from typing import Literal, Protocol
from ancrel_rsi_kernel.models import EvaluationRun, TrustLevel, Verdict
from ancrel_rsi_kernel.ports.sandbox import SandboxRunner
from ancrel_task_runtime.models import JsonObject, Sha256, WireModel


class ObjectiveAxis(WireModel):
    name: str                                    # 如 "optimality_gap", "solve_time_ms", "peak_memory_mb"
    direction: Literal["minimize", "maximize"]
    value: float
    unit: str = ""
    ci_low: float | None = None                  # 配对/重复采样置信区间下界
    ci_high: float | None = None                 # 配对/重复采样置信区间上界


class MetricVector(WireModel):
    axes: list[ObjectiveAxis]
    behavior_descriptors: dict[str, float | str] = {}   # 供 MAP-Elites 划格的可观测行为特征
    cost_usd: float = 0.0
    sandbox_cpu_seconds: float = 0.0
    wall_clock_seconds: float = 0.0


class CounterexampleTrace(WireModel):
    case_id: str
    invariant_name: str                          # 如 "capacity_conservation", "seed_determinism"
    summary: str                                 # 人类与变异器可读的精简反例说明
    details: JsonObject = {}                     # 结构化违例数据（如 bin_id, load=104 > cap=100）


class CascadeTierOutcome(WireModel):
    tier: Literal["tier0_invariants", "tier1_dev_benchmark", "tier2_sealed_holdout"]
    verdict: Verdict                             # 严格沿用四态: passed | failed | not_evaluated | untrusted
    trust_level: TrustLevel
    short_circuited: bool = False
    metrics: MetricVector | None = None
    counterexamples: list[CounterexampleTrace] = []
    bottleneck_profile: JsonObject = {}          # Tier 1 耗时热点/超时算例分布，仅开发集可见
    sealed_summary: JsonObject = {}              # Tier 2 仅返回聚合统计与配对区间，严禁含逐例轨迹


class CascadeEvaluationReport(WireModel):
    eval_run: EvaluationRun                      # 与 schemas/rsi-eval.v1.json 100% 兼容的核心成绩单
    tier_outcomes: list[CascadeTierOutcome]
    aggregate_metrics: MetricVector
    veto_reason: str | None = None


class SealedHoldoutEvaluator(Protocol):
    """独立凭据/进程边界的封存评估端口。搜索器与变异器无权调用读样本接口。"""
    async def evaluate_sealed(
        self,
        candidate_digest: Sha256,
        artifact_uri: str,
        incumbent_digest: Sha256,
        holdout_window_id: str,
    ) -> CascadeTierOutcome: ...
```

**诚实四态与反过拟合硬规则**：
1. **Tier 0 短路（`HardInvariantVeto`）**：只要数学可行性（如容量守恒、全部任务分配、无重叠排程）、确定性种子复现或性质测试（property-based test）出现任何违例，立即将总 `verdict` 置为 `failed`，**跳过昂贵的 Tier 1 / Tier 2**，将未运行的层级显式标为 `not_evaluated`（附违例标签 `short_circuited_by_tier0_veto`），并把结构化 `CounterexampleTrace` 喂回下一轮变异器用于精准修复。
2. **Tier 1 丰富画像反馈**：运行开发基准集，产出多目标 `MetricVector`（如 `optimality_gap` 最小化、`solve_time_ms` 最小化、`peak_memory_mb` 最小化、`feasibility_rate` 最大化）及超时/瓶颈画像（`bottleneck_profile`），明确告诉变异器“在哪些算例规模或结构上变慢/次优”。
3. **Tier 2 物理隔离封存（`SealedHoldoutEvaluator`）**：
   - 运行在独立进程或独立 OS 账户/容器中，挂载只读的隐藏算例目录；搜索器、变异器与经验记忆库**物理上没有该目录的读权限，也看不到任何封存样本 ID、输入实例、标签或逐例失败日志**。
   - 仅接受冻结的 `candidate_digest` 与 `incumbent_digest`，对同一批封存算例执行配对评估，并受 `max_holdout_queries_per_experiment` 硬配额约束（防 Dwork 等指出的适应性过拟合）。
   - 只返回聚合的 `passed / failed / not_evaluated / untrusted`、配对差值与置信区间；样本不足或容器异常时必须诚实返回 `not_evaluated` 或 `untrusted`，严禁折算为通过。

### 2.3 `EvolutionLoop` + `CandidateArchive` + `BudgetController`（领域无关进化层 `be.rsi-evolution`）

`be.rsi-evolution` 是一套完全领域无关的 L2 闭环进化引擎，作为 `TaskExecutor` 运行在 `be.task-runtime` 之上，天然继承单活租约（I1）、断线可续 SSE（I3）与崩溃检查点恢复能力。

#### （1）零供应商锁定的 `ModelProvider` 与可插拔 `MutationOperator`

同时彻底修复 `research/rsi-frontier-gap-analysis.md` 指出的 v0.3.0 耦合点（`durable_tasks.py:214` 直接读取 `self.agent.sessions[session].candidate`）：所有候选生成必须返回结构化 `MutationProposal`，宿主不窥探执行器内部状态。

```python
class ModelRequest(WireModel):
    model: str
    system_prompt: str
    user_prompt: str
    temperature: float = 0.2
    max_tokens: int = 4096
    seed: int | None = None
    response_schema: JsonObject | None = None


class ModelResponse(WireModel):
    content: str
    parsed_json: JsonObject | None = None
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float
    provider_model_id: str
    latency_ms: int


class ModelProvider(Protocol):
    """协议无关的大模型调用端口：内置 OpenAI-compatible HTTP、本地推理网关与离线确定性 Stub。"""
    @property
    def provider_id(self) -> str: ...
    async def complete(self, req: ModelRequest, operation_id: str) -> ModelResponse: ...


class MutationProposal(WireModel):
    parent_candidate_id: str
    operator_id: str
    rationale: str                                # 变异动机（面向日志与人审）
    patch: UnifiedDiffPayload | None = None       # 优先输出最小统一 Diff
    full_payload: JsonObject | None = None        # 或规范化完整载荷
    model_usage: dict[str, int | float] = {}


class MutationOperator(Protocol):
    @property
    def operator_id(self) -> str: ...
    async def propose(
        self,
        parent: CandidateNode,
        feedback: CascadeEvaluationReport,
        siblings: Sequence[CandidateNode],
        rng_seed: int,
    ) -> MutationProposal: ...
```

内置 4 类标准算子模板（业务方亦可自由插拔自定义算子）：
- `ReflectiveDiffMutator`：读取父代、Tier-0 反例与 Tier-1 瓶颈画像，调用 `ModelProvider` 生成针对性 Unified Diff（适配 Prompt 与 Solver 代码）。
- `ProfileGuidedCodeMutator`：面向求解器代码，将耗时热点函数与超时算例结构化注入提示词，引导算法复杂度/剪枝/数据结构改写。
- `ParameterTuningMutator`：不调用 LLM 的纯数值/贝叶斯/网格微调算子，用于低成本微调求解器超参（如退火温度、禁忌表长度、重启阈值）。
- `CrossoverMutator`：从 Archive 选取两个在不同目标轴或行为格互补的精英父代，尝试融合两者优势。

#### （2）双策略 `CandidateArchive`（`LineageParetoArchive` + `MapElitesArchive`）

```python
class ArchiveStrategy(Protocol):
    def insert(self, node: CandidateNode) -> ArchiveInsertResult: ...
    def select_parents(self, k: int, rng_seed: int) -> list[CandidateNode]: ...
    def frontier(self) -> list[CandidateNode]: ...
    def snapshot(self) -> ArchiveSnapshot: ...
```

- **`LineageParetoArchive`**：先用 Tier-0 硬约束与四态裁决过滤（凡 `verdict != "passed"` 的候选保留为“失败谱系节点”供反思参考，不进入精英前沿），再按显式工程目标向量（如 `optimality_gap ↓`、`solve_time_ms ↓`、`peak_memory_mb ↓`）执行支配剪枝——仅当 A 在所有轴均不劣且至少一轴严格更优时才淘汰 B，确保不因单一标量加权掩盖延迟暴涨或内存退化。
- **`MapElitesArchive`**：按领域工程师声明的**可观测行为描述符（Behavior Descriptors）**划格，例如在求解器中按 `(runtime_bucket ∈ {fast_approx, balanced, deep_search}, heuristic_family ∈ {greedy, local_search, metaheuristic})` 划分二维网格，在每个格内维护最优精英。这样即使某个 `deep_search` 或 `fast_approx` 分支当前全局排名不是第一，也能作为 **stepping stone** 被保留下来，避免种群早熟收敛（借鉴 AlphaEvolve 与 Mouret & Clune 的 MAP-Elites 思想）。

#### （3）硬上限 `BudgetController` 与崩溃可恢复检查点

`BudgetController` 对每一次进化实验（`Experiment`）强制施加四维硬上限：
- `max_llm_tokens` & `max_cost_usd`（模型调用成本硬顶）
- `max_sandbox_cpu_seconds`（沙箱算力硬顶）
- `max_wall_clock_seconds`（墙钟超时硬顶）
- `max_generations` & `max_evaluations`（代数与评测次数硬顶）

**崩溃恢复与防超支机制**：
- 每次调用 `ModelProvider.complete(..., operation_id=...)` 与 `CascadeEvaluator.evaluate(...)` 前，先向 `be.task-runtime` 写入预扣账检查点（绑定确定性 `operation_id` 与 `fence_token`）；完成后落盘真实消耗与 `CandidateNode` 摘要。
- 进程崩溃重启后，`EvolutionLoop` 从最新 `checkpoint_ref` 恢复，跳过已有回执的候选评测，已消耗预算绝不归零重算，触达任一预算上限立即进入 `budget_exhausted` 终态并冻结当前前沿（而非抛未捕获异常丢失成果）。

#### （4）`FairBudgetBenchmarkHarness`（同预算公平对照盲测框架）

直接落地 `research/rsi-frontier-gap-analysis.md` 中“**第一笔钱买信息**”的严格科学方法：

- 在**完全相同的模型版本、随机种子集合、总 Token/美元预算、总沙箱 CPU 预算与开发/封存数据切分**下，并行或串行运行四条实验臂（Arms）：
  1. **`incumbent`**：当前基线版本（零搜索成本参照）；
  2. **`single_shot`**：单次提示/修复生成；
  3. **`best_of_n`**：耗尽同等预算的独立多次采样（无跨代反馈），在开发集上选最优；
  4. **`reflective_evolution`**：耗尽同等预算的多代反思进化（带失败反例、瓶颈画像与 Pareto/MAP-Elites 档案）。
- **统计诚实输出**：
  - 每条臂仅冻结 1 个开发集赢家送入 `SealedHoldoutEvaluator`（严格配对评估同一批隐藏算例）；
  - 计算配对差值（Paired Delta）、Bootstrap / Wilson 置信区间、最差分层表现与单位增益成本；
  - 显式提醒样本量统计上界（例如：沿用缺口分析报告的精确二项公式，若在独立同分布下仅观测到 12 例零失败，95% 单侧失败率上界仍高达 `1 - 0.05^(1/12) ≈ 22.1%`；将上界压至 1% 需至少 299 例独立零失败观测），杜绝拿极小样例吹嘘“零回归”。
  - 明确给出三种裁决结论：`promote_reflective`（反思组在封存集上统计显著优于 best-of-N 与 incumbent）、`keep_cheaper_baseline`（增益未达门槛，保留更便宜方案）、`inconclusive_need_more_samples`（置信区间跨零，需扩充独立样本）。

### 2.4 `ContainerSandboxRunner`（强隔离执行器 · Fail-Closed）

`be.rsi-kernel` 的 `SubprocessSandboxRunner` 仅提供进程组超时与输出字节上限，明确声明 `os_isolation=False, network_policy="unrestricted"`，**绝不能用于执行 AI 生成的不可信求解器代码**。

Wave 3 在 `be.rsi-kernel` 新增生产级 **`ContainerSandboxRunner`**（面向 OCI 容器运行时：`docker` 或 `podman` rootless），同时修复 `durable_tasks.py:94-108` 中硬编码拒绝隔离请求的缺陷，改为统一的 `SandboxCapability.satisfies(required)` 逐项能力矩阵比对。

#### （1）本机容器环境实测勘探（2026-12-05，诚实记录）

在本架构评审机器（macOS）上执行只读探测的结果如下：

| 运行时工具 | 探测结果 | 工程含义 |
|---|---|---|
| `docker` (`/usr/local/bin/docker`) | **CLI 已安装，但 Daemon 未启动**（`docker.sock` 不存在） | 启动探测必须真实调用 `docker info` 握手，绝不能只查 `shutil.which("docker")` 就误判可用！ |
| `podman` / `colima` / `orb` / `lima` / `nerdctl` | **未安装** | 缺省容器运行时不可用时，必须严格触发 Fail-Closed 返回 `503`。 |
| `/usr/bin/sandbox-exec` | **存在**（macOS 遗留工具，已由 Apple 标记弃用） | 无法提供可移植的 Linux cgroups 内存/CPU 硬配额与容器文件系统隔离，**不得**冒充 `os_isolation=True`！ |

这一实测结果恰恰验证了 **启动期真探测 + 严格 Fail-Closed** 的必要性。

#### （2）OCI 强隔离默认执行参数

当 `ContainerSandboxRunner` 探测到健康的 Docker 或 rootless Podman 守护进程时，每次执行不可信候选都必须注入以下硬隔离标志：

```sh
docker run --rm \
  --network=none \
  --read-only \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --user 65534:65534 \
  --cpus="<max_cpu_seconds_quota>" \
  --memory="<max_memory_mb>m" \
  --memory-swap="<max_memory_mb>m" \
  --pids-limit=64 \
  -v "<ro_candidate_dir>:/workspace:ro" \
  -v "<ro_case_dir>:/cases:ro" \
  "<pinned_image_digest>" \
  python -I /workspace/runner_entry.py
```

并在宿主机侧叠加：
- **硬墙钟超时强杀**：超时立即执行 `docker kill <cid>` 并确认容器清理完毕，返回退出码 `124`；
- **合并输出字节上限**：流式截取 `stdout + stderr` 至 `max_output_bytes`，超限立即强杀返回 `125`（防日志炸弹）；
- **无外网、无持久化写盘、无提权、无特权能力、无宿主凭证注入**。

#### （3）Fail-Closed 策略与开发机 vs 生产/CI 运行档案

严格遵守 RFC-0002 I6：**当 Solver 任务要求 `os_isolation=True` 或 `network_policy="deny"` 而当前节点未检测到健康的 Docker/Podman 运行时，必须立即拒绝调度并返回 HTTP `503` / CLI exit `1` / `error.code = "SANDBOX_CAPABILITY_UNAVAILABLE"`，绝不允许静默降级为普通子进程执行！**

| 运行环境 | 推荐运行时 | 声明能力（`declared_capabilities()`） | 适用场景 |
|---|---|---|---|
| **Linux CI / 生产单机节点** | Rootless Podman 或 Docker Engine（含 seccomp + cgroups v2） | `os_isolation=True, network_policy="deny", max_memory_mb=..., max_cpu_seconds=...` | 运行所有 Solver 不可信候选与 Tier 0/1/2 完整评测 |
| **macOS 开发机（标准求解器开发）** | 启动 Docker Desktop / OrbStack / Colima | 同上（由 Linux VM 内核提供完整 cgroups 与网络隔离） | 本地完整运行 `be.rsi-solver-starter` 与容器故障注入测试 F12 |
| **无容器守护进程的受限 CI / 仅文本 Demo** | `SubprocessSandboxRunner` | `os_isolation=False, network_policy="unrestricted", max_memory_mb=None` | 仅可运行 Prompt Studio 等固定可信渲染器任务；任何声明 `os_isolation=True` 的 Solver 请求立即返回 `503`（除非开发者显式配置 `ANCREL_ALLOW_TRUSTED_LOCAL_SYNTHETIC=1` 专用于本机受信任合成代码单测，且成绩单 `trust_level` 强制降级为 `untrusted`！） |

> **关键安全设计**：即便开发者在无 Docker 的笔记本上显式启用 `dev_trusted_local` 调试自己的合成代码，内核也会将该次评估的 `trust_level` 强制标为 **`untrusted`**——因此任何严格发布策略（`ApprovalPolicy`）都会阻止它进入生产发布，彻底杜绝“本地降级结果混入正式发布”的事故。

### 2.5 锁解耦的崩溃安全写回（修复 `WritebackJournal` 持锁窗口）

实查当前已交付源码 `packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/writeback.py` 发现三处直接影响远程目标（Git 分支/PR、产物注册表、远程配置中心或未来记忆系统索引切换）的持锁瓶颈：
1. `_apply()`（L122–138）在 SQLite `BEGIN IMMEDIATE` 写事务内同步调用了 `self.adapter.apply_conditional()` 与 `self.adapter.verify_applied()`；
2. `_settle()`（L147–154）在 `BEGIN IMMEDIATE` 写事务内同步调用了 `self.adapter.inspect_target()`；
3. `revert_external()`（L211–227）在 `BEGIN IMMEDIATE` 写事务内同步调用了 `inspect_target()` 与 `adapter.revert_external()`。

对于本地文件 `os.replace`，这一窗口仅亚毫秒级；但一旦求解器把候选启发式发布到**远程 Git 仓库分支、CI Artifact Registry 或远程配置服务**，一次网络尾延迟（2–15 秒）就会全程卡死整库写锁，拖垮同一节点的事件写入与租约心跳！

同时注意到 `storage.py` 已建有部分唯一索引 `pending_scope ON journals(scope) WHERE pending=1` 与 `pending_target ON journals(target) WHERE pending=1`——这说明 **排他预留已经在 `INTENT` 落盘时由数据库唯一索引完成，根本无需在外部 I/O 期间长持 SQLite 写锁！**

**Wave 3 无锁外部 I/O 重构方案（3 段极短事务，100% 保留 F6 崩溃对账语义与既有 Schema）**：

```mermaid
sequenceDiagram
    participant C as Caller / Reconciler
    participant DB as SQLite KernelDB (WAL)
    participant A as CommitAdapter (Local / Git / Registry)

    Note over C,DB: TX1（短写事务 <1ms）：校验 INTENT + TTL，确认 pending=1 归属，释放 DB 锁
    C->>DB: BEGIN IMMEDIATE -> 读 INTENT & 校验 expires_at -> COMMIT

    Note over C,A: 无 DB 锁窗口：安全执行耗时外部 I/O（网络/Git/推送），其他 Scope 与心跳零阻塞
    C->>A: apply_conditional(target_uri, pre_digest, material)
    A-->>C: ApplyResult(post_digest)
    C->>A: verify_applied(target_uri, post_digest)
    A-->>C: True / False

    Note over C,DB: TX2（短写事务 <1ms）：按条件记录 APPLIED 或 CONFLICT_HELD，释放 DB 锁
    C->>DB: BEGIN IMMEDIATE -> UPDATE state='APPLIED' WHERE id=? AND state='INTENT' -> COMMIT

    Note over C,A: _settle() 同样先在锁外读取目标摘要，再进短事务结算
    C->>A: inspect_target(target_uri)
    A-->>C: TargetSnapshot(observed_digest)

    Note over C,DB: TX3（短写事务 <1ms）：推进 accepted_revision + 写 ReleaseRecord + state='COMMITTED'/'RECONCILED', pending=0
    C->>DB: BEGIN IMMEDIATE -> 校验 state 未被并发结算 -> 写入 receipt & COMMIT
```

- **F6 崩溃安全性完全等价**：
  - 若在 `TX1` 后、`apply_conditional` 前崩溃：重启后 `WritebackReconciler` 在锁外 `inspect_target()` 观察到 `observed == pre_target_digest` 且状态为 `INTENT`，进短事务将日志收敛为 `RECONCILED`（无副作用）。
  - 若在 `apply_conditional` 后、`TX2` 或 `TX3` 前崩溃：重启后 `WritebackReconciler` 观察到 `observed == post_target_digest`，进短事务补完 `accepted_revision` 与 `ReleaseRecord` 并标为 `RECONCILED`。
  - 若期间目标被第三方改写为第三种摘要：进短事务标为 `CONFLICT_HELD` 并完整保留外部修改，绝不覆盖。
- **`revert_external()` 同理拆解**：`TX1` 验权并检查无 `pending=1` 冲突 → 锁外执行 `inspect_target()` 与 `adapter.revert_external()` → `TX2` 写审计回执；若外部撤回期间被第三方修改，外部适配器自身的条件写（CAS）拒绝覆盖。
- **零 Schema 破坏**：`WritebackJournalEntry.state` 仍完全维持 `INTENT | APPLIED | COMMITTED | RECONCILED | CONFLICT_HELD`。

### 2.6 面向未来「整体记忆系统（Memory Studio）」的前瞻兼容钩子

为了确保 Wave 3 不会在 v0.5 引入“整体记忆系统（如跨会话情节记忆、压缩策略、检索路由与影子索引）”时被迫破坏性重写内核，我们在 `be.rsi-kernel/ports/` 与 `be.rsi-evolution` 冻结两组**薄可选协议（Zero Heavy Runtime Cost）**：

1. **`StatefulScenario` / `TrajectoryStep` 评估钩子（对接 `CascadeEvaluator`）**：
   - 允许评估器不局限于“单输入 → 单输出”无状态函数，而是按时间序回放多轮交互轨迹（`session_id`, `turn_index`, `timestamp`, `memory_state_digest`, `observation`, `expected_behavior`），使 Memory Studio 在 v0.5 可以直接作为 `CascadeEvaluator` 的 Tier-1 / Tier-2 阶段接入，原生复用 `BudgetController`、`MapElitesArchive` 与 `SealedHoldoutEvaluator`。
2. **`RolloutAdapter` 可选发布扩展协议（位于 `ancrel_rsi_kernel.ports.commit`）**：
   - 在 `CommitAdapter` 之上提供可选渐进投放接口，清晰区分“路由/索引别名切换（`rollback_route`）”与“撤销已写出外部数据（`revert_external`）”：

```python
class ShadowReport(WireModel):
    rollout_id: str
    sample_count: int
    divergence_rate: float
    invariant_violations: list[str]
    verdict: Verdict                             # 同样遵循四态，样本不足标 not_evaluated


class RolloutState(WireModel):
    rollout_id: str
    phase: Literal["shadow", "canary", "promoted", "rolled_back"]
    traffic_ratio: float                         # 0.0 ~ 1.0
    active_digest: Sha256


class RolloutAdapter(CommitAdapter, Protocol):
    """可选扩展：面向需要 Shadow 索引对比、金丝雀灰度与秒级路由撤流的宿主（如 Memory / Policy Studio）。"""
    async def shadow_verify(self, uri: str, candidate_payload: bytes, window_id: str) -> ShadowReport: ...
    async def canary_step(self, uri: str, rollout_id: str, traffic_ratio: float) -> RolloutState: ...
    async def rollback_route(self, uri: str, rollout_id: str, reason: str) -> RolloutState: ...
```

v0.4 的 Prompt Studio 与 Solver Starter 只需实现原有 `CommitAdapter`，零额外负担；v0.5 的 Memory Studio 只需实现 `RolloutAdapter`，即可无缝对接内核与人审预览。

---

## 3. 双示例协同：Prompt Studio（轻量 Demo）× Solver Starter（求解器参考骨架）

### 3.1 15 分钟上手路径对比

| 维度 | Prompt Studio（`be.rsi-studio-template` · 轻量参考 Demo） | Solver Starter（`be.rsi-solver-starter` · 求解器参考骨架） |
|---|---|---|
| **角色定位** | 最小、最直观的 15 分钟入门示范，验证“同预算反思是否值钱” | 求解器工程师直接拷贝/替换的工程级起点，覆盖代码进化全链路 |
| **合成领域** | 客服摘要 Prompt 包（`system.md` + `variables.yaml` + `rubric.yaml`） | **100% 合成的带容量约束作业调度 / 多维装箱求解器**（Capacitated Job-to-Machine Scheduling / Bin-Packing），含严格数学可行性校验器与多尺度算例集 |
| **本体适配器** | `PromptOntologyAdapter`（3 文件文本 + 变量校验） | `ScopedCodeOntologyAdapter`（`solver/heuristics/*.py` 可变；`solver/verifier/**` 与 `benchmarks/**` 摘要锁定不可变） |
| **评估漏斗** | 开发集（去重分层案例库）→ 独立 `SealedHoldoutEvaluator` | Tier 0 数学可行性硬一票否决（容量/无重复/全分配/确定性）→ Tier 1 开发算例集多目标画像 → Tier 2 隐藏算例封存集 |
| **进化策略** | `LineageParetoArchive` + `ReflectiveDiffMutator` + `FairBudgetBenchmarkHarness` | `MapElitesArchive`（按 `runtime_bucket × strategy_family` 划格）+ `ProfileGuidedCodeMutator` + `ParameterTuningMutator` + `FairBudgetBenchmarkHarness` |
| **默认沙箱** | `SubprocessSandboxRunner`（固定可信渲染器，零容器即可运行） | `ContainerSandboxRunner`（OCI `--network=none --read-only` CPU/内存硬限，缺运行时返回 `503`） |
| **原生扩展支持** | 纯 Python | 主线为 Python 启发式模块 + **附带外部 Rust/C++ 可执行二进制求解器 CLI 包装示例**（通过 stdin/stdout JSON 在同一容器沙箱内运行） |

### 3.2 具体装配示例 A：Prompt Studio 轻量 L2 盲测装配（~300 LOC 胶水）

Prompt Studio 在保留全部 v0.3.0 `draft / eval / preview / publish / rollback` 动词的基础上，仅需挂载 `EvolutionVerbPlugin` 与 `FairBudgetBenchmarkHarness` 即可升级为 L2 参考 Demo：

```python
from pathlib import Path
from ancrel_rsi_evolution import (
    BudgetLimits,
    EvolutionLoop,
    FairBudgetBenchmarkHarness,
    LineageParetoArchive,
    OpenAICompatibleProvider,
    OfflineStubProvider,
    ReflectiveDiffMutator,
    SealedFileHoldoutEvaluator,
)
from ancrel_rsi_studio_template.adapters.ontology import PromptOntologyAdapter
from ancrel_rsi_studio_template.adapters.evidence import PromptCascadeEvaluator

# 1. 零厂商锁定的模型提供方（CI 离线用确定性 Stub，真实实验切换 OpenAI-compatible 网关）
provider = OfflineStubProvider(seed=42)  # 或 OpenAICompatibleProvider(base_url=..., api_key_ref="env:LLM_API_KEY")

# 2. 组装通用进化循环（完全复用 v0.3.0 DraftStore / TaskRunner / ArtifactStore）
loop = EvolutionLoop(
    ontology=PromptOntologyAdapter(),
    evaluator=PromptCascadeEvaluator(dev_corpus_path=Path("data/dev_cases.jsonl")),
    holdout=SealedFileHoldoutEvaluator(
        sealed_dir=Path("/var/lib/ancrel-sealed/prompt-holdout"),  # 独立权限目录，搜索器不可读
        max_queries=3,
    ),
    mutator=ReflectiveDiffMutator(provider=provider, model="gpt-4.1-mini"),
    archive=LineageParetoArchive(axes=[("accuracy", "maximize"), ("p95_ms", "minimize")]),
    budget=BudgetLimits(max_cost_usd=2.0, max_generations=6, max_evaluations=24, max_wall_clock_seconds=600),
)

# 3. 一键运行四臂同预算盲测（Incumbent vs Single-Shot vs Best-of-N vs Reflective Evolution）
harness = FairBudgetBenchmarkHarness(loop=loop)
comparison = await harness.run_blind_test(base_revision=accepted_rev, seed=42)
```

**Prompt Studio CLI 实操流（严格 `ancrel.cli.v1` JSON 信封，纯 HTTP，退出码 `0/1/2`）**：

```sh
# 1. 启动 Prompt Studio 宿主
uv run ancrel-prompt-studio serve --port 8765

# 2. 发起同预算 L2 反思进化实验（支持 --no-wait 异步入队 + SSE 跟踪）
ancrel-prompt-studio experiment run \
  --strategy reflective \
  --max-cost-usd 2.0 \
  --max-generations 6 \
  --seed 42 \
  --idempotency-key exp-prompt-001 --json

# 3. 实时跟流观察每代变异、Tier 评估与预算消耗（断线可 --after-seq 续传）
ancrel-prompt-studio task events <task_id> --follow

# 4. 运行四臂同预算公平盲测（输出配对置信区间与 promote/keep/inconclusive 结论）
ancrel-prompt-studio experiment compare \
  --arms incumbent,single_shot,best_of_n,reflective \
  --max-cost-usd 2.0 --seed 42 --json

# 5. 查看 Pareto 前沿候选档案，选中通过封存裁决的候选进入原有人工预览与发布流
ancrel-prompt-studio experiment archive <experiment_id> --json
ancrel-prompt-studio release preview --draft-id <winner_draft_id> --eval-run-id <sealed_eval_id> --json
ancrel-prompt-studio release publish --preview-id <preview_id> --actor reviewer --reason "Sealed holdout +6.8% [95% CI +2.1%, +11.4%]" --json
```

### 3.3 具体装配示例 B：求解器（Solver）工程师如何基于 Ancrel 构建自己的自改进求解器

下面是求解器工程师拿到 **`be.rsi-solver-starter`** 后的完整工作方式——只需提供自己的**启发式模块**、**不可变数学可行性校验器**与**算例集**，其余隔离、防作弊、短路、进化、预算、盲测、人工审批与写回全部开箱即用：

```python
from pathlib import Path
from ancrel_rsi_kernel.sandbox import ContainerSandboxRunner, SandboxCapability
from ancrel_rsi_evolution import (
    BudgetLimits,
    CascadeEvaluator,
    CodeScopePolicy,
    EvolutionLoop,
    MapElitesArchive,
    ProfileGuidedCodeMutator,
    ScopedCodeOntologyAdapter,
    SealedProcessHoldoutEvaluator,
)
from my_solver.verifier import verify_schedule_feasibility   # 不可变数学校验器（Tier 0）
from my_solver.benchmarks import load_dev_instances         # 开发基准算例集（Tier 1）

# 1. 锁定代码写域：仅允许修改 heuristics/*.py，数学校验器与基准集密码学锁定不可变
scope_policy = CodeScopePolicy(
    mutable_globs=["solver/heuristics/**/*.py"],
    immutable_globs=["solver/verifier/**", "benchmarks/**", "policy/**"],
)
ontology = ScopedCodeOntologyAdapter.from_workspace(Path("./workspace"), policy=scope_policy)

# 2. 强隔离 OCI 容器沙箱（无 Docker/Podman 时严格返回 503，绝不静默降级）
sandbox = ContainerSandboxRunner(
    image="ancrel-solver-runner:py312-minimal",
    capabilities=SandboxCapability(
        os_isolation=True,
        network_policy="deny",
        max_memory_mb=512,
        max_cpu_seconds=30,
        max_output_bytes=65536,
        max_concurrency=2,
    ),
)

# 3. 组装三级漏斗：Tier 0 数学硬否决 -> Tier 1 开发集多目标画像 -> Tier 2 独立封存进程
evaluator = CascadeEvaluator(
    tier0_verifier=verify_schedule_feasibility,     # 任意容量/排程违例立即短路并输出反例
    tier1_instances=load_dev_instances(),           # 输出 optimality_gap ↓, solve_time_ms ↓, peak_memory_mb ↓
    tier2_holdout=SealedProcessHoldoutEvaluator(
        helper_cmd=["/usr/local/bin/ancrel-sealed-judge", "--suite", "solver-holdout-q4"],
        max_queries=5,
    ),
    sandbox=sandbox,
)

# 4. 组装 MAP-Elites 行为网格：同时保留“快速近似解”与“深度高质量解”分支
archive = MapElitesArchive(
    grid_axes={
        "runtime_bucket": ["fast_under_50ms", "balanced_50_250ms", "deep_over_250ms"],
        "search_family": ["constructive", "local_search", "metaheuristic"],
    },
    fitness_axes=[("optimality_gap", "minimize"), ("solve_time_ms", "minimize")],
)

# 5. 启动崩溃可恢复的求解器进化循环（全部通过 CommandHandler + TaskRunner 暴露 HTTP/CLI/UI）
solver_loop = EvolutionLoop(
    ontology=ontology,
    evaluator=evaluator,
    mutator=ProfileGuidedCodeMutator(provider=provider, model="claude-sonnet-4"),
    archive=archive,
    budget=BudgetLimits(
        max_cost_usd=10.0,
        max_sandbox_cpu_seconds=1800,
        max_wall_clock_seconds=3600,
        max_generations=12,
    ),
)
```

> **异构语言求解器（Rust / C++）接入说明**：`be.rsi-solver-starter` 同步提供一个 `examples/be.rsi-solver-starter/native_cli_wrapper/` 范例——将编译好的 Rust/C++ 求解器二进制打包进容器镜像，由 Python 薄桥接脚本通过 `stdin/stdout` JSON 交换算例与解向量，仍完全复用同一套 `ScopedCodeOntologyAdapter`（支持 C++/Rust 源码目录 + 容器内编译步骤）、`CascadeEvaluator` 与 `ContainerSandboxRunner`。

**Solver Starter CLI 实操流**：

```sh
# 1. 启动 Solver Starter 宿主（启动期自动探测 Docker/Podman 能力并在 /health 诚实声明）
uv run ancrel-solver-starter serve --port 8770

# 2. 启动带 MAP-Elites 与硬算力预算的求解器进化实验
ancrel-solver-starter experiment run \
  --archive map-elites \
  --max-cost-usd 10.0 \
  --max-cpu-seconds 1800 \
  --max-generations 12 \
  --idempotency-key exp-solver-001 --json

# 3. 检查进化状态、各层短路统计与剩余预算
ancrel-solver-starter experiment status <experiment_id> --json

# 4. 查看 MAP-Elites 行为网格与 Pareto 前沿（含每个格的最优 optimality_gap / solve_time_ms）
ancrel-solver-starter experiment archive <experiment_id> --view pareto --json

# 5. 将选中的精英分支冻结并送入独立封存集评测，再走人工 Preview -> Approve -> Writeback
ancrel-solver-starter eval run --draft-id <candidate_draft_id> --tier tier2_sealed_holdout --json
ancrel-solver-starter release preview --draft-id <candidate_draft_id> --eval-run-id <eval_run_id> --json
ancrel-solver-starter release publish --preview-id <preview_id> --actor reviewer --reason "Gap -4.2%, p95 latency -18%, 0 feasibility violations on sealed holdout" --json
```

### 3.4 CLI 扩展与 Ancrel 前端控制台集成（零核心包重写）

- **CLI 扩展（保持 `ancrel.cli.v1` 100% 兼容）**：
  - 新增四个标准实验子命令：`experiment run`、`experiment status`、`experiment archive`、`experiment compare`。
  - 全部通过统一 `CommandHandler` 路由，保持纯 HTTP 客户端（测试继续断言零 `sqlite3` 导入）、标准 `Idempotency-Key` / `If-Match` / `traceparent` 与 `0/1/2` 退出码。
  - 在 `schemas/cli-envelope.v1.json` 的 `error.code` 中以**严格向后兼容的增量方式**补充 4 个清晰错误码：`IMMUTABLE_PATH_VIOLATION`、`BUDGET_EXHAUSTED`、`HOLDOUT_QUERY_LIMIT_EXCEEDED`、`INVARIANT_VETOED`（旧客户端收到的仍是 exit `1` + 标准结构化错误对象）。
- **前端控制台集成（零重写 `@ancrel/ui` / `@ancrel/workspace`）**：
  - 在 `examples/be.rsi-studio-template/console/` 与 `examples/be.rsi-solver-starter/console/` 中，直接组合已有组件呈现进化视图：
    - **`WorkspaceShell`**：左侧导航切换“实验运行 / 候选档案（Pareto & MAP-Elites）/ 分级漏斗详情 / 发布审批”。
    - **`DataTable`**：展示候选谱系表（Parent → Child、Generation、Tier-0 状态、多目标指标列 `optimality_gap` / `solve_time_ms` / `cost_usd`、封存裁决状态与 Pareto 标记）以及四臂同预算盲测对比表（含配对置信区间）。
    - **`UnifiedDiffBlock`**：点击任意候选节点即时对比相对父代或当前生产基线的受限代码/Prompt 差异。
    - **`EventList`**：通过 `@ancrel/client-core` `subscribe()` 实时渲染进化代数进展、Tier-0 否决反例与预算消耗事件，断线自动续传。

---

## 4. 新增线路契约、黄金向量与双读目录演进（v0.4.0）

### 4.1 新增向后兼容线路 Schema：`schemas/rsi-evolution.v1.json`

既有 5 份 `v1` Schema（`cli-envelope`, `rsi-task`, `rsi-ontology`, `rsi-eval`, `rsi-release`）保持 100% 向后兼容，所有 v0.3 黄金向量 `01`–`08` 零改动全绿。新增 **`schemas/rsi-evolution.v1.json`**（Draft 2020-12，注册入 `tooling/catalog/src/schemas.ts`）冻结以下核心对象：

| 对象名 | 核心字段与不变量 |
|---|---|
| `BudgetLimits` & `BudgetUsage` | `max_llm_tokens`, `max_cost_usd`, `max_sandbox_cpu_seconds`, `max_wall_clock_seconds`, `max_generations`, `max_evaluations` 及对应 `consumed_*` 实时账本 |
| `ObjectiveAxis` & `MetricVector` | 多目标轴列表（`name`, `direction ∈ {minimize, maximize}`, `value`, `unit`, `ci_low`, `ci_high`）、`behavior_descriptors` 与单次资源消耗 |
| `CascadeTierOutcome` | `tier`, `verdict`（四态）, `trust_level`, `short_circuited`, `metrics`, `counterexamples[]`, `bottleneck_profile`, `sealed_summary` |
| `CandidateNode` | `candidate_id`, `parent_candidate_id`, `generation`, `artifact_digest`, `operator_id`, `eval_run_id`, `verdict`, `metrics`, `pareto_rank`, `map_elites_cell`, `created_at` |
| `ArchiveSnapshot` | `experiment_id`, `strategy ∈ {lineage_pareto, map_elites}`, `total_candidates`, `frontier_ids[]`, `cells{}` |
| `Experiment` | `experiment_id`, `scope_id`, `task_id`, `base_revision`, `status ∈ {queued, running, budget_exhausted, succeeded, failed, cancelled}`, `budget_limits`, `budget_usage`, `archive_snapshot` |
| `BlindTestComparison` | `comparison_id`, `seed`, `shared_budget`, `arms[]`（含 `arm_id`, `winner_candidate_id`, `sealed_verdict`, `paired_delta`, `ci_95`, `worst_stratum`, `consumed_budget`）, `decision ∈ {promote_reflective, keep_cheaper_baseline, inconclusive_need_more_samples}` |

同步在 `schemas/golden-vectors/rsi-v1/` 增补 4 组跨语言黄金向量（Python `pytest` + TS `Ajv2020` 双向校验）：
- `09-evolution-experiment-and-budget.json`（实验创建、预算消耗与 `budget_exhausted` 终态）
- `10-cascade-tier0-veto-and-metrics.json`（Tier-0 硬否决短路 + 反例轨迹 + 未运行高层 `not_evaluated`）
- `11-archive-pareto-and-map-elites.json`（Pareto 前沿与 MAP-Elites 行为格快照）
- `12-fair-budget-blind-comparison.json`（四臂同预算盲测与配对置信区间报告）

### 4.2 Python Workspace 与双读目录演进（35 → 37 公开条目）

`packages/backend/python/pyproject.toml` 新增两个工作区成员，Ancrel Catalog 从 35 项演进至 **37 项**（全部 32 个 `fe.*` + 3 个 v0.3 `be.*` 保持 100% 绿灯，`be.example-queue` 仍严格 `404`）：

| 目录 Item ID | Kind | 包名 / Import | Provenance | 职责定位 |
|---|---|---|---|---|
| `be.task-runtime`（既有，升 v0.4.0） | `library` | `ancrel-task-runtime` | `extracted` | 耐久任务、租约栅栏、游标 SSE、检查点 |
| `be.rsi-kernel`（既有，升 v0.4.0） | `library` | `ancrel-rsi-kernel` | `extracted` | 控制平面、锁解耦写回日志、可配置层级 `EvalGate`、`ContainerSandboxRunner`、薄 `RolloutAdapter` 钩子 |
| **`be.rsi-evolution`（新增）** | `library` | `ancrel-rsi-evolution` (`ancrel_rsi_evolution`) | `original` (`origin: "ancrel"`) | `EvolutionLoop`、`BudgetController`、`ModelProvider` SPI、`MutationOperator`、`LineageParetoArchive`、`MapElitesArchive`、`ScopedCodeOntologyAdapter`、`CascadeEvaluator`、`SealedHoldoutEvaluator`、`FairBudgetBenchmarkHarness` |
| `be.rsi-studio-template`（既有，升 v0.4.0） | `service-template` | `ancrel-rsi-studio-template` | `original` | 轻量 Prompt Studio 参考 Demo（升级 L2 反思进化 + 同预算盲测） |
| **`be.rsi-solver-starter`（新增）** | `service-template` | `ancrel-rsi-solver-starter` (`ancrel_rsi_solver_starter`) | `original` (`origin: "ancrel"`) | 求解器参考骨架（100% 合成带容量约束作业调度/装箱求解器 + 数学可行性校验器 + 容器强沙箱 + CLI/Skill + 前端控制台 + Rust/C++ CLI 包装示例） |

---

## 5. 六大核心架构拍板分叉点（D1–D6，供 Owner 决策）

以下 6 项分叉点需 Owner 明确拍板后，方按 [`docs/plans/wave3-generalized-rsi-execution-plan.md`](../plans/wave3-generalized-rsi-execution-plan.md) 启动 Milestone 3A。

### D1 · 包拆分：独立新包 `be.rsi-evolution` vs 直接塞进 `be.rsi-kernel`

- **推荐方案（Option A）**：**独立发布新库包 `be.rsi-evolution`（`ancrel-rsi-evolution`，单向依赖 `be.rsi-kernel` 与 `be.task-runtime`）**；`be.rsi-kernel` 仅做最小底层增强（锁解耦写回、可配置评估层级、`ContainerSandboxRunner` 与薄可选端口）。
- **备选方案（Option B）**：将进化循环、预算控制、模型 Provider、MAP-Elites 档案、代码写域适配器与盲测框架全部并入 `be.rsi-kernel`。
- **优缺点权衡**：
  - *Option A 优点*：职责边界极其清晰——只需 L1 安全人审与条件写回的业务宿主可以只装轻量零 LLM 依赖的 `be.rsi-kernel`；需要 L2/L3 闭环进化的 Solver / Prompt / Memory 宿主再加装 `be.rsi-evolution`。控制平面安全不变量（I1–I12）与快速迭代的搜索算法解耦演进，降低核心内核回归面。
  - *Option A 缺点*：多维护 1 个 workspace 成员包、1 份 `catalog/items/be.rsi-evolution.json` 与导出脚本（增量维护成本极低）。
  - *Option B 优点*：减少一个 PyPI 包名与 import 命名空间。
  - *Option B 缺点*：`be.rsi-kernel` 迅速膨胀为“大泥球”，把 LLM HTTP 客户端、统计置信区间、搜索算法与安全审批/写回事务混在同一安全信任域内，违背最小依赖原则。
- **推荐方案的具体交付物与理由**：交付独立 `packages/backend/python/rsi-evolution/`、`catalog/items/be.rsi-evolution.json` 与 `content/backend/rsi-evolution.mdx`。理由：保持 `be.rsi-kernel` 作为“极简高可信控制面”的长期稳固性。
- **复议触发条件**：若未来进化层出现与 `DraftStore`/`WritebackJournal` 无法通过公开协议解耦的紧密事务耦合，才评估将最小共享原语下沉至 `be.rsi-kernel`（而非合并整包）。

### D2 · 求解器代码沙箱默认引擎：OCI Container（Fail-Closed）+ 可插拔微虚拟机 SPI vs 仅进程组限制

- **推荐方案（Option A）**：**以 OCI 容器（rootless `podman` / `docker`，`--network=none --read-only` + CPU/内存/PID 硬限）为求解器默认隔离引擎，严格 Fail-Closed（缺运行时返 `503`），同时保持 `SandboxRunner` SPI 可插拔升级至 Firecracker / gVisor / E2B**。
- **备选方案（Option B）**：继续仅使用 `SubprocessSandboxRunner`（进程组超时 + 临时目录 + 输出上限），靠静态 AST 检查防作弊。
- **优缺点权衡**：
  - *Option A 优点*：真正兑现 RFC-0002 I6 与求解器执行不可信代码的安全底线（阻断外联、内存耗尽 OOM 隔离、只读文件系统、支持编译执行任意语言求解器）；Docker/Podman 在 Linux CI 与 macOS 开发机均有成熟生态；`SandboxRunner` SPI 保证多租户时代可平滑切换 Firecracker/E2B。
  - *Option A 缺点*：本机运行 Solver 完整容器测试需要开发者启动 Docker Desktop / OrbStack / Colima（或 Linux Podman），单次冷启动比裸进程多约 100–300ms（可通过 Tier-0 先拦截与批量算例单容器执行摊薄）。
  - *Option B 优点*：零外部依赖，任何笔记本开箱即跑。
  - *Option B 缺点*：AST 黑名单极易被 Python 反射或 C 扩展绕过；一旦 AI 生成的求解器代码出现内存泄漏、死循环 fork 或读取宿主环境变量/外发数据，宿主机直接沦陷，完全不具备生产可信度。
- **推荐方案的具体交付物与理由**：在 `be.rsi-kernel` 交付 `ContainerSandboxRunner`（含真实守护进程握手探测、强隔离标志、OOM/超时/输出超限强杀与 `503` Fail-Closed 单测）及 `SandboxCapability.satisfies()` 动态检查。理由：执行生成代码是隔离边界的质变点，宁可诚实报错也绝不静默裸奔。
- **复议触发条件**：当平台迈向**多租户共享集群**（需要阻断同内核容器逃逸）时，基于同一 `SandboxRunner` SPI 新增 `FirecrackerSandboxRunner` 或托管 `E2BSandboxRunner`。

### D3 · 求解器参考骨架选型：100% 合成组合优化求解器（Python + 原生 CLI 桥接示例）vs 纯抽象空模板

- **推荐方案（Option A）**：**交付 100% 合成、可一键运行并端到端触发全部 F9–F14 验收的组合优化求解器骨架（`be.rsi-solver-starter`：带容量约束的作业调度/多维装箱问题），默认 Python 启发式模块 + 附带外部 Rust/C++ 可执行求解器 CLI 包装示例**。
- **备选方案（Option B）**：仅交付一个带空壳 `TODO` 函数的抽象模板目录，由求解器团队自行填满校验器、算例与进化配置。
- **优缺点权衡**：
  - *Option A 优点*：组合优化/装箱调度是求解器工程的“最大公约数”，天然具备严格的数学可行性硬约束（容量守恒、作业全分配、无冲突）、清晰的多目标权衡（最优性间隙 vs 求解耗时 vs 内存）与可解释的行为描述符（供 MAP-Elites 演示）；CI 可以每天真实跑通整条进化与防篡改链路，骨架永不腐烂；求解器工程师 15 分钟看懂后直接替换 `heuristics/`、`verifier/` 和 `benchmarks/` 即可开工。
  - *Option A 缺点*：需要编写一套干净的合成算例生成器、参考精确/下界评估器与 1–2 个基线启发式（约 600–900 行代码）。
  - *Option B 优点*：首版编写最快。
  - *Option B 缺点*：无法在 CI 中实证 `CascadeEvaluator`、`ScopedCodeOntologyAdapter` 与 `MapElitesArchive` 的真实协同效果，极易退化为“纸面接口”，且对真实求解器工程师几乎没有示范价值。
- **推荐方案的具体交付物与理由**：交付 `packages/backend/python/rsi-solver-starter/`、`examples/be.rsi-solver-starter/`（含 CLI walkthrough、前端控制台与 native CLI 桥接范例）及 `catalog/items/be.rsi-solver-starter.json`。理由：用可验证、可运行的垂直切片检验宏观架构，彻底杜绝纸上谈兵。
- **复议触发条件**：当第一个真实业务求解器落地并总结出第二类典型求解器范式（如连续数值优化 / SAT-SMT 求解器）时，可在 `examples/` 下补充轻量适配器食谱（Recipe），不改变核心包形态。

### D4 · 真实大模型 Provider 接入边界：协议无关 `ModelProvider` SPI vs 绑死单一厂商 SDK

- **推荐方案（Option A）**：**在 `be.rsi-evolution` 定义极简 `ModelProvider` SPI，内置零重依赖的 `OpenAICompatibleProvider`（基于已有 `httpx` 实现，原生兼容 OpenAI / Gemini / Claude 兼容网关 / 本地 vLLM & Ollama）与 `OfflineStubProvider`（100% 确定性离线回放），严禁在核心库强依赖任何单一厂商官方 SDK**。
- **备选方案（Option B）**：直接将 `openai` 或 `anthropic` 官方 SDK 作为 `be.rsi-evolution` 的硬依赖并直接透传其消息对象。
- **优缺点权衡**：
  - *Option A 优点*：避免被单一供应商 SDK 的破坏性升级与传递依赖锁死；通过统一 `operation_id` 实现成本核算与幂等缓存；CI 零外部 API Key 即可靠 `OfflineStubProvider` 100% 确定性复跑；真实团队切换云端大模型或内网私有模型只需换配置或写 40 行薄适配器。
  - *Option A 缺点*：厂商专属高级特性（如特定平台的私有缓存控制头）需通过可选 `provider_options` 字段或轻量外部适配器包扩展。
  - *Option B 优点*：短期少写约 80 行 HTTP 客户端封装代码。
  - *Option B 缺点*：把模型商对象泄露进进化日志与 Schema，且强迫使用本地/其他云端模型的求解器团队安装无用重型依赖。
- **推荐方案的具体交付物与理由**：交付 `ModelProvider` Protocol、`OpenAICompatibleProvider`（纯 `httpx` + `SecretProvider` 取密钥 + 自动脱敏）与 `OfflineStubProvider`。理由：保持核心进化层轻量、中立、可离线复现。
- **复议触发条件**：若团队广泛需要某厂商原生非 OpenAI 兼容协议的专有特性（如原生工具流/上下文缓存协议），以独立可选 extra 或轻量插件包（如 `ancrel-provider-*`）提供，仍不进入核心依赖。

### D5 · Wave 3 阶段切分：两步门控交付（`v0.4-alpha` → `v0.4.0`）vs 一步全量交付

- **推荐方案（Option A）**：**两步门控交付**：
  - **Milestone 3A（`v0.4-alpha`）**：先交付 `be.rsi-evolution` 核心（`EvolutionLoop`、`BudgetController`、`LineageParetoArchive`、`ModelProvider` SPI、`SealedHoldoutEvaluator`、`FairBudgetBenchmarkHarness`）与 Prompt Studio 轻量 L2 升级，**立刻跑出一份真实的同预算四臂盲测报告**（验证“买信息”决策门）。
  - **Milestone 3B（`v0.4.0`）**：合并 `be.rsi-kernel` 无锁写回与 `ContainerSandboxRunner`，补齐 `ScopedCodeOntologyAdapter`、`CascadeEvaluator`、`MapElitesArchive`、`be.rsi-solver-starter`、双读目录/文档站（37 项）与 F9–F14 全套独立验收。
- **备选方案（Option B）**：单次大爆炸交付全部进化层、容器沙箱、无锁写回、Solver Starter 与文档站，最后一次性联调验收。
- **优缺点权衡**：
  - *Option A 优点*：严格践行“先买信息、再扩平台”的工程纪律——在投入容器沙箱与求解器骨架联调前，先用最小闭环验证 `EvolutionLoop`、预算会计与封存评测的接口手感，第一时间暴露设计摩擦并拿到真实盲测数据；每个里程碑的合并与回滚半径极小。
  - *Option A 缺点*：需要两次集成合入与一次轻量中期门控评审（额外协调开销约半天）。
  - *Option B 优点*：看似只需一次总收口。
  - *Option B 缺点*：一旦进化接口或封存协议在真实盲测中发现需要调整，会同时波及 Prompt Studio、Solver Starter、Schema 黄金向量与文档站，返工半径翻倍。
- **推荐方案的具体交付物与理由**：在执行计划中拆分为清晰可独立验收的 Milestone 3A（`v0.4-alpha`）与 Milestone 3B（`v0.4.0`），并明确 3A → 3B 的门控检查清单。理由：最大化反馈速度，最小化架构返工风险。
- **复议触发条件**：若 3A 在同预算盲测中发现当前反射变异算子相比 `best_of_n` 无净收益，不停止 3B 求解器平台建设（因求解器的 Tier-0 反例与瓶颈画像结构远强于短 Prompt），但会及时调整 Prompt Studio 默认推荐策略并据此优化变异提示与档案选择策略。

### D6 · 有状态/线上灰度接口（为未来记忆系统预留）：现在冻结薄可选协议 vs 等 v0.5 再破坏性改内核

- **推荐方案（Option A）**：**现在就在 `be.rsi-kernel/ports/commit.py` 冻结薄可选协议 `RolloutAdapter`，并在 `be.rsi-evolution` 冻结 `StatefulScenario` 评估钩子（零重运行时依赖、现有适配器无需实现）**。
- **备选方案（Option B）**：完全不预留任何有状态轨迹或灰度投放接口，等 v0.5 启动 Memory Studio 时再回头修改 `be.rsi-kernel` 与 `CascadeEvaluator` 核心签名。
- **优缺点权衡**：
  - *Option A 优点*：新增不到 80 行纯 Protocol/Pydantic 契约定义，零运维与性能负担，却提前锁死了“路由撤流（`rollback_route`）≠ 外部数据撤回（`revert_external`）”与“时间线轨迹评估”的架构语义，防止 v0.4 的模型设计把未来记忆系统写死在门外。
  - *Option A 缺点*：需要克制边界，防止在 v0.4 过度实现真实的 Istio/Argo 适配器（本 RFC 明确限制 v0.4 只冻结协议与内存桩单测）。
  - *Option B 优点*：v0.4 少写约 80 行接口定义。
  - *Option B 缺点*：v0.5 接入 Memory Studio 时极大概率需要破坏性修改 `CascadeEvaluator`、`ApprovalPolicy` 与 `WritebackJournal` 边界。
- **推荐方案的具体交付物与理由**：在 `be.rsi-kernel/ports/commit.py` 新增 `RolloutAdapter` / `ShadowReport` / `RolloutState`，在 `be.rsi-evolution` 新增 `StatefulScenario` 协议与类型检查单测，**明确不在 v0.4 实现任何生产流量网格/Memory 存储后端**。理由：以近乎零的成本换取 v0.5 零破坏性演进空间。
- **复议触发条件**：待 v0.5 Memory Studio 真实原型落地时，根据实际影子索引切换与多轮回放需求验证这两个薄协议是否需要增补可选字段（遵循 `v1` 增量兼容原则）。

---

## 6. 风险矩阵、版本与治理规范

### 6.1 风险矩阵与缓解策略

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| 求解器候选通过修改校验器、硬编码算例或读环境变量作弊 | 评估分数虚高、生产灾难 | `ScopedCodeOntologyAdapter` 锁定 `immutable_manifest_sha256`（F9）；`ContainerSandboxRunner` 强制 `--network=none --read-only` 且不注入任何密钥；`SealedHoldoutEvaluator` 物理隔离隐藏算例（F11） |
| 无容器守护进程环境误降级为普通子进程运行不可信代码 | 宿主机安全边界击穿 | 启动期真实执行 `docker/podman info` 握手探测；缺失必需隔离能力一律返 `503 SANDBOX_CAPABILITY_UNAVAILABLE`（F12）；显式本地调试模式强制降标 `trust_level = untrusted` 阻断发布 |
| 远程写回目标网络慢拖死 SQLite 单库写锁 | SSE 卡顿、租约心跳超时触发误回收 | 锁解耦重构：所有 `CommitAdapter` 外部 I/O 全部移出 SQLite `BEGIN IMMEDIATE` 事务，仅保留亚毫秒级状态机落盘，同时以 `pending=1` 唯一索引保排他性 |
| 进化循环崩溃重启导致重复调 LLM 或突破费用预算 | 成本失控、实验不可复现 | `BudgetController` 每次模型/沙箱调用前绑定确定性 `operation_id` 预扣账并写 `task-runtime` 检查点；重启只恢复未完成步骤，触顶立即停机冻结前沿（F13） |
| 封存集被反复查询产生适应性过拟合 | 线上表现显著劣于盲测报告 | `SealedHoldoutEvaluator` 强制 `max_queries` 硬配额且只返回聚合统计 + 配对置信区间，绝不返回逐例轨迹；鼓励按时间窗滚动更新封存集 |
| 新增两个包与一份 Schema 破坏既有 35 个目录条目 | v0.3.0 基线退化 | 既有 5 份 `v1` Schema 与 8 组黄金向量零破坏；`tooling/catalog` 校验下限升级为 `fe >= 32` 且 `be >= 5`；Stage 4 强制复跑 F1–F8 + F9–F14 与全套 FE 消费者/E2E 测试 |

### 6.2 版本与治理规范

- **发布版本号**：Milestone 3A 内部里程碑标记为 **`0.4.0-alpha.1`**；Milestone 3B 正式发布为 Ancrel Catalog release **`0.4.0`**。Python 工作区 5 个包统一发布 `0.4.0`（`stability: "experimental"`）；前端 4 包若无变更保持原版本，由 `registry/<id>.json` 如实记录。
- **配套 ADR（Milestone 3A / 3B 同步落盘）**：
  - `content/adr/0010-evolution-engine-and-model-provider-boundary.md`（记录 D1、D4 与 `schemas/rsi-evolution.v1.json` 冻结契约）
  - `content/adr/0011-fail-closed-container-sandbox-and-scoped-code-ontology.md`（记录 D2、D3 与防作弊写域锁定规则）
  - `content/adr/0012-lock-decoupled-writeback-and-stateful-rollout-hooks.md`（记录无锁外部写回事务拆分与 D6 前瞻钩子）
- **产品侧设计页**：在 Milestone 3B 发布 `content/rfc/0003-generalized-rsi-and-solver-platform.mdx`，关联 5 个 `be.*` 目录条目与 `0.4.0` 发布快照。
- **只读与零泄漏红线**：全过程严禁触碰 `/Users/jecosine/Projects/jws/rule-studio`；`tooling/lint/leak/scan.mjs` 扩展扫描 `packages/backend/python/{rsi-evolution,rsi-solver-starter}/**` 与 `examples/be.rsi-solver-starter/**`，保持零泄漏。
