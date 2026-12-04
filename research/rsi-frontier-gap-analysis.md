# Ancrel RSI 引擎：从可恢复的人工发布，到可验证的自改进

**工程评审 · 2026-12-04 · 范围：v0.3.0 Single-Node Durable Profile**

## 1　执行摘要：我们现在站在哪里？

**定位为强 L1，工程就绪度可记作 L1.5。** Ancrel 已经能回答一次变更由谁提出、评过哪些材料、谁批准、崩溃后外部目标究竟写成了什么。它还答不了下一个问题：在相同成本下，系统能否根据上一轮的错误提出更好的候选，并在未见过的数据上胜过当前版本？前者有故障注入与真实进程重启证据；后者需要新实验。建议批准一个 Prompt Studio 对照试点，下一笔平台投资以盲测结果决定。[验收记录][accept] · [候选生成][ontology] · [评估器][cases]

| 本报告的成熟度量尺 | 可验收的升级条件 |
|---|---|
| L0 · Ad-hoc Scripting | 能生成或修改产物，重试、重放和发布责任依赖操作者。 |
| L1 · Safe Mutation Substrate & HITL Control Plane | 草稿隔离、证据绑定、人工授权、可审计的条件写入和故障恢复共同成立。 |
| L2 · Closed-Loop Search | 同一预算内生成多个候选，依据执行反馈选择父代、产生后代；候选与评分可追溯，并能与一次生成比较。 |
| L3 · Anti-Overfitting & Online Verification | 选择集与封存集独立，时间外推经过检验；影子流量和受限金丝雀可以观察回归并撤流。 |
| L4 · Episodic Memory & Graduated Autonomy | 跨任务经验在盲测中有增益；只有经过校准、影响可界定、可逆的变更才可按策略自动晋级。 |
| L5 · Open-Ended Meta-Architecture | 在受控实验中共同改进多类产物、工具编排或改进策略，跨任务分布复验，外部裁判和生产授权仍独立。 |

这里的等级是本文用于投资决策的累积验收门槛。**v0.3.0 正式跨过 L1，距 L2 差一个能被证伪的搜索实验，距 L3 再差独立数据和线上对照。** “.5”表示若干下一阶段的前置能力已就位，没有把不同子系统的评分取平均。搜索、抗过拟合、强 OS 隔离、经验复用和多节点 HA 单项约 L0.5–L1。与下文 DGM、ADAS 论文相比，Ancrel 对发布失效模式给出了更直接的可复验证据；这些论文对搜索、选择、迁移的实验更深入。现有材料不足以给学术仓库的生产安全性排总名次。[F1–F8][accept] · [DGM][dgm] · [ADAS][adas]

**按投资顺序，前五项缺口**是能累积反馈的候选搜索、有独立裁判的离线及在线评估、覆盖身份和执行环境的隔离、能证明跨轮收益的失败记忆、能控制误放率的分级审核。多节点是第六项独立部署决策。出现跨主机容灾承诺或租户排队问题时，它会升为上线前置条件。当前证据支持先用一台机器把效果测清楚。[部署边界][readme] · [搜索与评分的关系][alpha] · [适应性评估][holdout]

## 2　Ancrel v0.3.0 实盘能力拆解

以下按 RFC 的不变量编号核对默认耐久宿主。F1–F8 是项目在 2026-12-02 记录的故障场景。本次另将当前分支基线导出到独立临时目录，按锁文件安装并复跑 Python：**122 passed，1 条 Starlette TestClient 弃用警告**。列出的历史现场数字来自验收报告；复跑的范围是 Python 套件。[RFC 0002 §2][rfc] · [独立验收及环境][accept]

| 已有能力 | 实现钉点 | 具体验证与边界 |
|---|---|---|
| I1 单活与租约栅栏 | `idx_runs_single_active` 约束每个 task 的活动 run；认领递增 fence，提交时检查 owner、期限与 fence。[索引][ddl] · [SQLiteTaskStore][store] | F5：A 超时，B 取得 fence 2，A 恢复后追加事件与终结均失败。约束单位是 task，多个独立 task 可并发。[存储测试][storetest] |
| I2 事务与幂等 | 任务状态、事件序号、幂等回执在任务库的同一事务提交；迁移与热路径分开。[实现][store] | F1：同键同载荷重放，不同载荷 409。另测提交原子性和热路径无 DDL。这项保证止于该事务边界，外部文件另有 I7。[存储测试][storetest] |
| I3 游标 SSE | `stream_task_events` 从两个游标的较大值回读持久日志，通知只唤醒读取者，terminal 后结束。[SSE][sse] | F4：丢弃全部通知、两次断线后 Python 和 TS 都补回 4/4 个事件，终态一次。这里重放的是事件。[流测试][streamtest] · [现场记录][accept] |
| I4 草稿隔离与外部编辑 | `DraftStore` 校验 base 与草稿版本，写前比对目录内容摘要。[草稿][drafts] | F3 两个保存只成功一个，漏传 base 被拒；F8 保留外改字节并报告冲突。试跑不会提升 accepted head。[草稿测试][drafttest] |
| I5 四态证据 | `EvalGate` 冻结套件成员和候选摘要，缺项填 `not_evaluated`，可信度不足的通过项降为 `untrusted`；其余区分 `passed` 与 `failed`。[内核][eval] | F7：严格策略连显式确认也阻断两种未验证状态；宽松策略须确认，重启保留策略版本和审批人。模板严格策略还核对实际 12 个 case ID。[策略][commitad] · [发布测试][releasetest] |
| I6 诚实声明沙箱能力 | `SubprocessSandboxRunner` 以临时目录、最小环境、进程组和输出上限执行；模板默认单槽、20 秒、64 KiB 合计输出。[沙箱][sandbox] · [调用点][tasks] | F8 不支持的隔离返回 503。进程组超时、合并输出限额有测试。默认网络 unrestricted，CPU/内存硬配额与 OS isolation 均未声明。[沙箱测试][sandtest] |
| I7 预览批准与跨边界对账 | preview 绑定材料、基线、diff、目标前像、评估摘要和 TTL；`WritebackJournal` 先提交 INTENT，再条件写、记 APPLIED、提交 COMMITTED。[预览][preview] · [日志][journal] | F2 过期不写，成功重放沿用回执；F6 写文件后杀宿主，重启时后像匹配则恢复回执，遇第三种摘要则 CONFLICT_HELD。INTENT 仍为前像可以无回执收敛。内部 rollback 追加版本，外部 revert 另验摘要。[发布测试][releasetest] · [真实宿主测试][hosttest] |
| I8 统一命令入口 | HTTP、纯 HTTP CLI 与同信任域 `ScopedMCP` 汇入宿主 `CommandHandler`，CLI 返回 `ancrel.cli.v1`，跟流另有 NDJSON。[命令][handler] · [宿主][app] · [CLI][cli] | 以 agent 发布，三入口各拒绝且各新增恰好一条审计。模板信任 loopback 的 `X-Actor`，公网身份认证和租户授权要由部署补齐。[实测][hosttest] · [身份说明][readme] |
| I9 传输与授权分离 | `AgentExecutor` 管会话和操作交付；`HostToolGateway` 按会话、作用域与动词签发短时一次性 grant；重启使未消费 grant 失效。[会话协议][agentport] · [网关][gateway] | 离线 executor 持久化 operation；独立进程按原 ID 将 delivery_unknown 对账为 delivered。第三方供应商仍须提供自己的确认语义。[离线实现][offline] · [适配器测试][adtest] |
| I10 追踪与脱敏 | 宿主从 traceparent 提取关联信息，流式 redactor 处理跨 chunk 的已知敏感字面值。[请求上下文][app] · [脱敏实现][redact] | F8 的合成哨兵在日志、审计、SSE、CLI 错误中零明文命中；另测每种切分位置。该证据限于配置的脱敏规则。[边界测试][boundtest] · [验收][accept] |
| I11 线路互操作 | 五份 JSON Schema 和共用黄金向量锁定命令、任务、草稿、证据、发布。React 控制台通过 HTTP client、subscribe 和 diff 组件消费；FE/BE 各自构建。[向量][vectors] · [控制台][ui] | Python 与 TS 均有消费者；验收另查后端无 FE import，浏览器跑通人工提问至发布。[Python 契约测试][pytestvectors] · [TS 契约测试][tsvectors] · [验收][accept] |
| I12 来源与领域隔离 | runtime、kernel 的 catalog 标为 extracted，Prompt Studio 标为 original，领域实现放模板。[运行时条目][catrt] · [内核条目][catk] · [模板条目][catt] | 发行验收在构建产物存在时跑泄漏扫描，并对指定领域标记做零命中核对。这是对规定范围的检查。[扫描器][scan] · [验收][accept] |

**用一个改动读懂现状。** 示例从 `system.md` 缺少 `{{next_step}}` 开始，`synthesize()` 发现变量缺失便追加一行。固定 renderer 对 6 个 incremental、4 个 scope_guard、2 个 historical_guard 样例作字符串比较；人工 reviewer 预览后发布到工作区文件。离线 agent 确实保留会话和交付回执，却没有利用上一次失败来选择下一次改法。一次重试可恢复和长期积累经验，是两项不同的验收。[生成函数][ontology] · [固定样本][cases] · [任务实现][tasks] · [操作指南][skill] · [可执行 walkthrough][walk]

**值得保留的架构资产**是人和 agent 共用一条变更控制路径，最终评估和批准可以指向相同字节。它使候选生成器可以被替换，线上冲突仍按同一套规则停住。四组领域 SPI 分别是 `OntologyAdapter`、`EvidenceAdapter + Evaluator`、`DomainVerbPlugin`、`CommitAdapter + ApprovalPolicy`。传输、工具授权、沙箱是另一组运行时边界。默认 `DurableStudio` 与测试用 preview 路径也应区分，涉及崩溃恢复的结论以 durable host 为准。[接口目录][ports] · [宿主装配][app] · [故障测试][hosttest]

## 3　前沿 RSI 工程落地的七个维度

### 3.1　自改进系统：谁在进化，谁负责裁决？

| 系统与证据 | 变异、选择与保留 | 对 Ancrel 的含义 |
|---|---|---|
| ADAS，Hu、Lu、Clune，2024 | Meta Agent Search 读取历史设计及表现，编写新的 agent 代码，评估后加入设计档案；论文还研究跨任务、跨模型迁移。[原文][adas] | 让历史方案、失败条件和成本进入下一轮上下文。单一任务上胜出后仍需迁移测试。 |
| Darwin Gödel Machine，Zhang 等，2025 | 父代分析编码评测日志、修改自身代码，在编码基准上实测子代；从档案选父代，使暂时落后的支路也有机会成为 stepping stone。作者还记录了目标分数提高、原问题仍存在的实例。[算法与安全讨论][dgm] · [Sakana AI][sakana] | 可借父子谱系和失败反馈。经验适应度不提供数学上的单调改进保证，更不能充当发布授权。 |
| AlphaEvolve，Novikov 等，Google DeepMind，2025 | 程序数据库采父代及参考程序，Gemini 提出修改，用户提供的可执行 evaluator 打分；可用分级评估先筛便宜用例。数据库结合 MAP-Elites 和岛屿种群思想。Borg 调度启发式有作者报告的部署案例。[技术报告 §2][alpha] · [部署说明][borg] | 优先挑有可靠 oracle、可批量回放的领域。评分若贵于生成，首要优化是分段筛选与缓存。 |
| Gödel Agent，Yin 等，2024；Hyperagents，Zhang 等，2026 | 前者让 LLM 在高层目标下改自身逻辑；后者把任务 agent 和能修改两者的 meta agent 放入可编辑程序，研究改进过程本身的变化。[Gödel Agent][godel] · [Hyperagents][hyper] | 这是 L5 的实验参照。评价协议、授权根与生产凭证应处在候选的可写范围之外。 |
| SWE-agent，Yang 等；OpenHands，Wang 等，2024 | 工具接口让模型观察、编辑、执行并读取反馈，适合产生一次任务内的修复轨迹；两项工作分别研究 agent-computer interface 和软件 agent 平台。[SWE-agent][swe] · [OpenHands][openhands] | “能反复修眼前的任务”可作为生成器；声称“引擎在改进”还需要下一代独立受测。 |

MAP-Elites 的原义是按行为描述符划格，在不同格保留局部精英。全局分数较低的程序可能含有另一类任务所需的解法。对 Prompt Studio，可以按“缺项处理／语言变体”等**可观测行为**保留有代表性的候选，先与只保留全局第一名的策略做同预算比较。样本不足以支撑每格比较时，简单父子档案更容易解释；DGM 的档案也不能直接等同于 MAP-Elites 网格。[Mouret 与 Clune，2015][map] · [DGM 附录 A.2][dgm] · [AlphaEvolve §2.5][alpha]

### 3.2　Prompt 与程序优化：让失败指出下一轮改哪里

| 方法 | 反馈怎样改变搜索 | 适用条件与代价 |
|---|---|---|
| OPRO、EvoPrompt | OPRO 把旧解及分数放入 prompt 产生新解；EvoPrompt 用 LLM 在离散文本上实现种群变异与组合。[Yang 等，2023][opro] · [Guo 等，2023][evo] | 只需候选与标量评分，可当低成本搜索基线。分数相同的两种错误无法由标量直接区分。 |
| DSPy BootstrapFewShot、MIPROv2 | 前者从满足指标的轨迹构造示例；后者联合提议 instruction 和 demonstrations，以验证反馈搜索组合。论文 MIPRO 与库中 MIPROv2 应分别引用。[DSPy 实现][boot] · [MIPROv2][miprodoc] · [Opsahl-Ong 等，2024][mipro] | 多阶段 prompt 可分模块调优，须锁定每次编译的数据和指标；单个很小的模板宜先测简单基线。 |
| TextGrad、Trace / OptoPrime | TextGrad 沿计算图回传自然语言批评；Trace 将可调参数、执行依赖与丰富反馈组织成优化问题，OptoPrime 据此提议更新。[Yuksekgonul 等，2024][textgrad] · [Cheng 等，2024][trace] | 文本“梯度”是候选修改方向，缺少数值导数的下降保证。应实测批评是否比同预算随机重试增加收益。 |
| GEPA | 读取执行轨迹与反馈，反思并改写选定模块；按验证实例上的互补表现选择候选，可组合互补改进。[Agrawal 等，2025，§3][gepa] | 开发集上可见的差异很适合指导下轮提案。保留一版擅长缺字段、一版擅长多语言的模板，能检验组合是否同时保住两种行为。 |

建议每个候选随附父代摘要、变异范围、可见失败、模型版本、调用成本和评分环境。把必须满足的安全性质设为硬门槛，通过后再比较正确率、p95 延迟、token 成本；当 A 在各维度均不劣且至少一维更好时才淘汰 B。**按工程成本建立的 Pareto 前沿是本文设计**，与 GEPA 按验证实例保留互补解的选择准则有别。重复采样和置信区间可避免把一次低延迟误当优势。[GEPA §3.3][gepa] · [冻结评估上下文][eval]

### 3.3　评估与反投机：谁可以看见哪些反馈？

Goodhart 风险出现在搜索器获准持续优化一个有偏代理时。Gao 等在有独立“金标”奖励模型的合成实验中测到代理回报与真实目标可以背离；Dwork 等解释了反复按测试反馈选假设为何会使留出集本身过拟合。SWE-rebench 从新产生的软件工程任务持续构造评测，为“按时间更新测试”提供了可检查的实践。Ancrel 的 input fingerprint 能证明用的是同一套材料，却不会让公开的 12 个样例变成独立证据。[奖励过优化][goodhart] · [适应性留出集][holdout] · [SWE-rebench][rebench] · [模板样例][cases]

| 建议的证据通道 | 谁能看、做什么决定 | 失败时如何处理 |
|---|---|---|
| 开发回放与性质测试 | 生成器可看失败轨迹。按租户／问题家族去近重，再按时间切分；用 property-based testing 覆盖字段缺失、空值、Unicode 等性质。用 mutation testing 故意删占位符或颠倒条件，检查评测是否检出。[Hypothesis][hypothesis] · [PIT 原理][pit] | 存活的非等价变异提示 oracle 有盲区；先修测量，再加搜索预算。 |
| 独立封存 / rolling holdout | 冻结候选后由隔离服务评一次，与 incumbent 在同案例上配对；只把晋级决定送回，限制查询次数，下一窗口用更晚的数据。训练、近重复数据、裁判输出均不得流入经验库。[适应性留出集][holdout] · [SWE-rebench][rebench] | 数据复用、样本不足或标签漂移时冻结晋级。新窗口对不同风险层分别报告差值和不确定性。 |
| 主观质量 | 盲化候选名，随机顺序、交换 A/B 再评，和人工锚点按错误类型校准。Zheng 等报告位置、冗长和自偏好偏差；两次交换结论矛盾的项目可交人工。[MT-Bench / Chatbot Arena][judge] | 锚点错判率超过预设预算则撤销该类自动裁决资格；模型自己报的置信度不直接用作通行证。 |
| Shadow → Canary | Shadow 复制请求、丢弃镜像响应，另禁副作用。Canary 才给有限流量返回候选结果，用预先约定的质量非劣界、延迟和错误率控制扩流。Argo 的分析可成功、失败或不确定。[Istio][istio] · [Argo Rollouts][argo] | 安全不变量破坏立即撤流；统计策略按固定样本窗口或有效的序贯边界停止，证据不足保持原权重。区分“恢复路由”和“撤销已经写出的外部效果”。[序贯推断][seq] · [Ancrel 写回][journal] |

**十二例全过能说明多少？** 假设样本独立、随机抽自部署分布，观察到 12 次零失败，失败率的单侧 95% 二项上界仍为 `1 − 0.05^(1/12) ≈ 22.1%`。若要在同一假设下把上界压到 1%，至少需要 299 次独立零失败观测。计算来自零失败概率 `(1 − p)^n`。模板的十二例是固定合成样本，实际不能用这一公式给生产风险定界。试点应按业务容忍的误放率倒推样本需求，重复同一客户或模板的记录按簇处理。[固定用例][cases]

下图标出试点中最容易接错的一条线。开发样本的失败原因可以进入反思；封存评测只给独立审批方看，运营侧可为下一时间窗采集新案例。

```mermaid
flowchart TD
  A["开发样本与失败轨迹"] --> B["生成和筛选多个候选"]
  B --> A
  B --> C["冻结一个候选摘要"]
  C --> D["独立封存评测"]
  D --> E{"证据可信且达到预定门槛？"}
  E -->|否或不足| F["保留当前版本"]
  E -->|是| G["影子运行：无外部写入"]
  G --> H["人工授权小流量金丝雀"]
  H --> I{"业务指标与护栏"}
  I -->|通过| J["逐步扩流"]
  I -->|回归| K["撤流并对账外部写入"]
  I -->|不确定| L["停止扩流，等待证据"]
```

### 3.4　执行隔离、工具授权与自治等级

**三个位置需要不同的权限。** 模型提供方只接收获准发送的数据，工具网关只接受当前任务的短时能力，执行候选的进程只接触只读输入和临时输出。Ancrel 已有第二项的局部实现，尤其是绑定和一次性消费；当前 reviewer 身份来自可信本机入口，默认 runner 明确声明没有 OS 隔离。把模型 SDK 接上去不自动获得可信身份或安全执行。[网关][gateway] · [loopback 边界][readme] · [能力声明][sandbox]

| 隔离选择 | 工程收益 | 引入时须验收 |
|---|---|---|
| Rootless container + seccomp | daemon 与容器在非 root 身份下运行，系统调用过滤减少可用接口，仍共享宿主内核。[Docker rootless][rootless] · [seccomp][seccomp] | 禁网、只读挂载、CPU/内存上限、根文件系统和临时写盘配额分别探测；任一必需能力缺失返回 503。 |
| gVisor / Kata / Firecracker | gVisor 用应用内核隔离宿主 syscall 接口；Kata 用轻量 VM 承载容器；Firecracker 以 KVM microVM 提供独立 guest 内核。[gVisor][gvisor] · [Kata][kata] · [Firecracker][fire] | 实测依赖兼容性、冷启动、内存及镜像更新成本。多租户运行不可信代码前做租户间隔离验收。 |
| 托管沙箱 | E2B 公开其基于 Firecracker 的运行时；Modal 提供独立 Sandbox 接口，便于把 runner 置于宿主之外。[E2B][e2b] · [Modal][modal] | 对数据驻留、出站阻断、超时销毁、能力不足的失败回执做合同与接口验证，供应商 SLA 单列。 |

OPA 的策略决策与执行可分开，Cedar 根据 principal、action、resource、context 计算授权。建议由可信宿主构造这些字段，网关兑现策略，agent 不能把角色作为提示词传入。用一套独立的**权限档**表达渐进自治：A0（Observe）只读；A1（Draft + HITL）可试验、发布需人；A2 在预授权对象、影响预算和时窗内自动晋级；A3 连续执行仍受预算、熔断和独立撤权控制。这里 A0–A3 对应常称的自治 L0–L3，与 §1 整体成熟度分开计量。当前本机模板的发布行为相当于 A1。[OPA][opa] · [Cedar][cedar] · [模板发布][durable]

### 3.5　耐久执行：事件续读、工作流重放与检查点

| 路线 | 故障后从哪里继续／如何等人 | 并发、HA、运维的取舍 |
|---|---|---|
| **Ancrel** | `TaskRunner` 恢复过期租约，再调用注册的 executor；业务自行读 checkpoint、对账 operation。SSE 重放已提交事件。模板提问的 deadline 是 10 分钟。[runner][runner] · [任务实现][tasks] | 进程内 semaphore 和单机双 SQLite WAL 易于部署；任务库、内核库、产物及目标同一故障域。跨周计时、主机故障切换、公平调度尚无验收。[模板部署][readme] |
| **Temporal** | 确定性 workflow 根据 Event History 重建控制流，Activity 承载外部 I/O；持久 Signal/Update 适合跨日或跨周决策，外部副作用仍需幂等。[重放][temporal] · [消息][signals] | 多 worker/task queue，可按键与权重公平分发；部署服务或付托管成本，同时承担 workflow 版本兼容性。[队列公平性][fair] |
| **Restate** | 调用 journal 保存已完成步骤；awakeable 对应外部一次回调，durable promise 用于 workflow 内等待，可配持久超时。[步骤日志][restate] · [外部事件][awake] | 分区处理与日志复制是不同机制；跨节点要配置两者并演练 failover。适合有明确服务调用边界的编排。[集群][restcluster] |
| **DBOS** | 库把 workflow、step 进度写 PostgreSQL；恢复时复用已完成步骤，可把等待建模为消息。[架构][dbos] · [工作流][dboswf] | 与已有 Postgres 配合可减少独立服务；要核对恢复协调、数据库 HA、每队列及各 worker 并发和连接预算。 |
| **Prefect / Inngest** | Prefect 用 work pool 连接编排与运行环境；Inngest 将函数拆成可持久化步骤。前者适合批量评估的基础设施编排，后者适合事件驱动短步骤。[work pools][prefect] · [durable steps][inngest] | Inngest 可按租户 key 限制同时执行的步骤；限并发和公平排队要分别验收。pool 配置本身也不证明业务动作可安全重试。[流控][flow] |
| **LangGraph** | graph 按 thread 保存 checkpoint，interrupt 等人工回复后恢复；含 interrupt 的节点从头执行，因此之前的副作用须幂等。[官方中断语义][langgraph] | 图内反思循环易于表达；持久存储、租户配额与外部发布原子性仍需宿主承担。适合作为搜索器内部编排。 |

**选择触发条件。** 单机缓慢首先看排队、DB 写锁等待、模型与 evaluator 延迟占比。若主要等待模型，增加数据库节点不会直接缩短它。若要求整机故障后继续发布，单换任务数据库仍留有文件卷这个单点。只有出现多日等待、工作流跨服务升级或多租户 SLO 时，才比较托管 Temporal、Restate 与 Postgres 适配器的人力和恢复成本。验收同一故障剧本，并用同一租户混合负载比较等待时间。[Ancrel 故障域][readme] · [DBOS][dbos] · [Restate HA][restcluster]

还有一个直接影响选型的实现细节：`WritebackJournal._apply()` 在内核库的写事务内执行 `apply_conditional()` 和 `verify_applied()`，本地文件 adapter 的目录锁依赖写者合作。接入远程配置中心时，网络尾延迟会延长持锁时间；建议先用目标原生条件写、幂等 operation 和独立对账测这个窗口，再考虑提高 worker 数。Stonebraker 等在 CIDR 2026 讨论了多步骤工作流正确性与持久补偿；它解释了为何完成队列迁移后还得单独验证外部副作用。[写回事务][journal] · [本地文件锁][commitad] · [CIDR 论文][cidr]

### 3.6　经验记忆：下一次尝试具体会得到什么？

Reflexion 把试错反馈写成 episodic memory，用语言提示下一次尝试；Voyager 将验证过的可执行技能存入库，按任务取用；ExpeL 从累积经验提炼可跨任务调用的经验并检索示例。ACE 进一步把上下文当作 playbook，通过生成、反思、整理和增量更新降低整篇重写导致的细节流失。这些是外部记忆与检索机制，工程上可在冻结模型权重的条件下验证。[Shinn 等，2023][reflex] · [Wang 等，2023][voyager] · [Zhao 等，2023/2024][expel] · [Zhang 等，2025，ACE][ace]

建议把**案例轨迹 → 失败簇 → 可撤销规则**串起来。例如“可选字段为空时保留了多余分隔符”，记录触发条件、开发集反例、修复候选、适用 scope 和反例日期；下次只检索匹配的少数条目。过期规则可撤回，每条经验有脱敏来源与可回溯版本。做三臂实验：无记忆、等 token 随机经验、相关检索。按时间和问题家族留出，记录重复错误率、首次修复通过率、成本和跨域误导；收益若只发生在旧样本就停止推广。任务 checkpoint、artifact parent 和交付回执可作来源，尚无被下一轮调用的经验策略。[现有 artifact 与草稿测试][drafttest] · [执行入口][tasks] · [ACE 增量更新][ace]

### 3.7　扩展人工审核：把注意力留给有信息增益的判断

Mozannar 与 Sontag 将“模型处理还是交给专家”形式化为联合决策的成本问题。Anthropic 2026 年的产品观测发现，经验较多的用户既更常自动批准，也更常主动中断；数据是观察性的，不能推出减少审批一定降低风险。GitHub 环境保护提供一个工程先例，能指定 reviewer 并阻止部署发起人自审。综合来看，优化目标应是可接受误放风险下的审核负担，单看通过率或点击数会误导。[Learning to Defer][defer] · [Anthropic 实测][anthropic] · [GitHub 环境保护][ghreview]

建议给 reviewer 的首屏只放变更语义、影响对象与流量、旧新行为的代表性反例、最差分层、可逆性与证据置信区间，保留原始 diff 和 case；相同风险和失败模式可以聚类展示，逐一绑定预览摘要，任何成员过期立即剔除。路由顺序为硬阻断 → 高影响或不确定送审 → 经校准的低风险预授权 → 随机抽查。监测误放、漏报、审批耗时、人工推翻率和未审队列年龄；发现新失败簇即撤销该类预授权。现有 console 的 diff、事件、人工答复与发布按钮提供改造入口。[控制台][ui] · [预览绑定][preview]

## 4　八维差距矩阵

下表将七个研究维度中的“执行隔离”与“发布治理”分开，并单列已有控制平面；把搜索与优化合为一个投资维度。**工业栏列可核验的先进实践，学术栏列代表性探索，各列不代表同一套系统同时达到全部能力。** 子项等级描述该能力的证据深度；严重度以共享部署和持续改进为目标。

| 能力维度 | Ancrel 当前 | 工业先进实践 | 学术探索或理论参照 | 缺口／程度 | ROI 判断 |
|---|---|---|---|---|---|
| 变更控制与发布一致性 | 强 L1，CAS、冻结 preview、journal 对账及双回退 [F2/F3/F6][accept] | 条件写、受保护的部署审批、渐进投放 [GitHub][ghreview] · [Argo][argo] | DGM 评实证适应度；论文未给出与 F6 等价的外部写回验收 [DGM][dgm] | 低（本地协作写者）；接新目标须证明幂等、前后像与冲突保留 | 按需演进 |
| 候选生成与搜索 | L0.5，固定 synthesize，有产物 lineage [实现][ontology] | 可执行 evaluator、候选库、分级筛选 [AlphaEvolve][alpha] | GEPA 的互补解和 ADAS 的架构搜索 [GEPA][gepa] · [ADAS][adas] | 高；缺真实模型、跨轮选择、预算与同预算基线 | 高 ROI 必补 |
| 评估泛化与线上验证 | L1，四态诚实，12 例共享 renderer [样例][cases] | 镜像流量、灰度分析与撤流 [Istio][istio] · [Argo][argo] | 时间更新与留出集适应性偏差 [SWE-rebench][rebench] · [Dwork 等][holdout] | 高；缺封存、统计门槛、真实结果采样与回滚演练 | 高 ROI 必补 |
| 身份、工具和执行隔离 | 工具授权 L1；OS 隔离 L0.5 [边界][readme] | 独立 guest 内核、策略决策和执行分离 [Firecracker][fire] · [OPA][opa] | 编码 agent 的执行环境与接口设计 [OpenHands][openhands] | 高（共享主机／执行不可信候选）；需认证主体、强制资源与 egress 控制 | 高 ROI 必补 |
| 耐久性、HA 与公平 | 单节点 L1；跨机 L0.5 [任务库][store] | 可重放流程、分区复制、租户队列 [Temporal][temporal] · [Restate][restcluster] · [Inngest][flow] | 多步骤工作流一致性与持久补偿 [Stonebraker 等，2026][cidr] | 单机低，共享服务高；缺共享产物、恢复协调、背压、跨租户隔离与灾备验证 | 按需演进 |
| 经验检索与反思 | L0.5，有会话回执与运行记录，缺跨任务检索 [会话][offline] · [调用点][tasks] | 持久状态和执行轨迹可作为输入 [LangGraph][langgraph] | 语言反馈、可执行技能库、增量 playbook [Reflexion][reflex] · [Voyager][voyager] · [ACE][ace] | 中高；缺作用域、来源、失效机制及对照试验 | 高 ROI 必补 |
| 人工审核与分级自治 | L1 / A1，发布须 reviewer [发布][durable] | 保护环境、分段放量、干预观测 [GitHub][ghreview] · [Anthropic][anthropic] | 按专家与模型联合损失分流 [Learning to Defer][defer] | 审核量增长时高；缺影响范围、抽查、误放校准和熔断 | 高 ROI 必补 |
| 多产物与元架构自改进 | L0.5–L1，有领域 SPI，交付一个 Prompt 模板 [SPI][ports] · [模板][catt] | 在可验证目标内优化算法 [Borg 案例][borg] | 修改任务 agent 与改进者本身 [Hyperagents][hyper] | 与 L5 距离大；缺跨领域迁移证据、独立裁判和长期开放式实验 | 学术前沿暂不追 |

## 5　哪些必须补，哪些不宜盲追？

**第一笔钱买信息。** 先做生成器和封存评估的配对实验。只买真实 LLM 会得到更贵的演示，只扩充同时暴露给搜索器的回放集会奖励记题。先给定每任务模型调用和评估预算，让 one-shot、独立多次采样选优、反思进化三者竞争。只在反思组对成本相当的独立采样还有增益时，才扩大档案和反思链。给 optimizer 看开发集失败原因，同时把封存样本、标签、逐例结果从 agent、工具与记忆检索中隔离。[GEPA][gepa] · [适应性评估][holdout]

**第二笔钱买可控的真实环境。** 只修改数据形态的 prompt、只调用固定可信 renderer，可先在单机做盲测；开始执行生成代码、接真实流量或允许不同信任域的用户后，身份鉴别、隔离 runner、写入目的地和出站策略成为准入项。影子评估与失败记忆可先做，自动晋级要等风险样本和撤流演练。生产库上 Postgres 可以承担事务事实源；Redis 可承担唤醒或配额缓存，断 Redis 仍应从事件日志补读。是否需要两者取决于 SLO、租户干扰和运维责任。[单机契约][readme] · [事件回读][sse] · [DBOS][dbos] · [gVisor][gvisor]

| 暂缓的投入 | 容易被误读的“进步” | 进入下一阶段前要看到什么 |
|---|---|---|
| 无界修改 kernel、裁判或安全策略 | 候选通过了自己改过的考试；旧版本的审计语义也随之改变。DGM 已记录代理目标失真。[DGM][dgm] | 隔离实验分支、不可由候选写入的裁判、跨域复验；控制平面变更走独立维护者审核。 |
| 直接复制开放式 meta-agent | 新颖架构搜索和运算量可能同时上升，作者报告的迁移不等于本域收益。[ADAS][adas] · [Hyperagents][hyper] | 先在两个独立产物类别上证明冻结内核的 L2/L3 基线有持续收益，再比较每单位成本的增量。 |
| 单一 LLM judge 同分即自动合并 | 位置、回答长度和自偏好会让一致的分数掩盖系统性错误。[Zheng 等][judge] | 盲评互换、人工锚点、分层误放上界和线上止损均达预注册门槛；高影响动作始终单独授权。 |

## 6　三阶段路线图：v0.4 → v0.5 → v1.0

**先保留已有事务和线路语义，再扩展宿主装配。** 下图中的虚线是拟新增路径。搜索状态属于内部实验，客户端仍可沿 task receipt、SSE、draft、preview 跟踪一次变更。候选生成器没有发布凭证。

```mermaid
flowchart LR
  U["CLI / HTTP / scoped MCP"] --> H["CommandHandler"]
  H --> D["草稿 CAS"]
  D -.-> E["EvolutionStrategy 与真实模型"]
  E -.-> C["CandidateArchive"]
  C -.-> V["开发回放与反思"]
  V -.-> E
  C -.-> B["封存评估与独立裁决"]
  B -.-> P["冻结预览及审批"]
  D --> P
  P --> J["WritebackJournal"]
  J --> T["条件写入目标"]
  T -.-> O["Shadow / Canary 与撤流"]
  V -.-> M["经整理的失败记忆"]
  M -.-> E
```

| 阶段与目标 | 具体接入点与必要改动 | 版本出口／停止条件 |
|---|---|---|
| **v0.4 · L2，先做 Prompt Studio** | `DomainVerbPlugin` 提供“开始实验”动词，注册只改草稿的新 `TaskExecutor`；`EvolutionStrategy` 按预算选父代，`CandidateArchive` 用父摘要、策略版本、评测指纹、模型配置和成本索引不可变 artifact。补充 provider 的结构化候选返回机制，消除宿主对 `agent.sessions[session].candidate` 的直接读取。由可信宿主分配 operation ID，重试只复用完成的模型输出。[宿主耦合处][tasks] · [会话协议][agentport] · [任务注册][runner] | 至少可追踪一次“失败 → 修订 → 后代重评”；中断后不重复已确认的操作。固定预算的盲测增益及区间达到事先约定门槛后扩量；若与独立采样相当，保留更便宜方案。人工 publish 保持原路径。 |
| **v0.5 · L3，独立裁判和真实反馈** | `EvidenceAdapter` 生成不可猜测的样本引用，私有 `HoldoutEvaluator` 在独立身份下核对候选；按数据版本替换模板硬编码 case 成员的 `PromptApprovalPolicy`。注入 `ContainerSandboxRunner`，将 `EvaluationTasks.requirements()` 对隔离能力的固定拒绝改为逐项比较声明。发布观察器管理 shadow、canary 和路由回执，由 `CommitAdapter` 保证目标条件写。[模板策略][commitad] · [沙箱协议][sandboxport] · [固定装配][tasks] | 证明搜索账户读不到封存集；禁网和配额实测有效；shadow 零对外副作用；canary 样本不足停留，预置回归可触发撤流。复跑 F1–F8、跨语言向量，加入 runner 崩溃、统计证据过期、撤流与第三方改写冲突。 |
| **v1.0 · 以受限 L4 为目标** | `MemoryStore` 从已脱敏的开发轨迹产生可撤销经验；`RiskTierPolicy` 给出影响与送审决定。A2 需新增受策略约束的发布主体、预授权记录和独立动词，在内核显式核对，而非给 agent 传 reviewer 标头。若服务承诺跨机 HA，先抽取 store/journal 所需事务接口并替换本地文件目标：Postgres 事务与 fence、共享版本化对象、幂等提交，Redis 通知可丢；限额按租户分配。[发布鉴权][journal] · [宿主分支][app] · [runner 类型依赖][runner] | 消融证明记忆降低新任务的重复失败；低风险档经影子决策校准和抽查，高影响保持人工，预算耗尽或漂移即降回 A1。若承诺 HA，另测主机断电、数据库切换、通知全丢、热点租户争抢和跨周人工回复。 |

四组适配器的分工决定迁移成本：**Ontology** 决定可变的材料和语义 diff；**Evidence** 决定冻结什么、谁可评分；**Verbs** 承接搜索、检索和新任务；**Commit + Policy** 管目标前后像与发布证据。新实验指标可先作为有版本的旁路记录，由摘要绑定 preview；当消费者确需新增字段时再升级 schema 和双端黄金向量。替换沙箱、任务数据库和机器发布身份均涉及具体宿主改造，不能只新增一个同名类。适配器复用的收益在于保住可验证的边界。[实际端口][ports] · [宿主装配][durable] · [线路向量][vectors]

### 建议先批准的试点

1. **Prompt Studio：用客服摘要验证“反思是否值钱”。** 现有 12 例保作契约冒烟，另建经授权、去标识的案例库，覆盖缺字段、多语言和历史格式；人工在候选生成前锁定正确性与可接受差异。以同模型、相同总调用费和同一组输入，比较 incumbent、单次提案、独立采样选优、带档案的两代以上反思。按问题家族做配对区间并报告最差分层、p95 延迟、成本与观察窗口。封存集仅裁决冻结赢家，预先选定最小业务收益、非劣界与停止规则。第一轮决策只有三种：换候选、保留基线、证据不足再采样。[现有 prompt 与用例][cases] · [GEPA][gepa] · [留出集理论][holdout]
2. **Policy Studio：条件性第二试点。** 首轮有净收益后，在 Ancrel 自己的合成策略包上，用规则真值表与“禁止扩大授权范围”等性质验证领域可移植性。复用同一搜索器，替换规则本体、领域动词、回放 oracle 和写回 adapter；在 shadow 中比较两版决策，只送差异簇给 reviewer。验收包括相同输入重放、拒绝边界不退化、审批后条件写及外改冲突保留。此处是试点设计，没有调用真实 Rule Studio 或使用其数据。[四组 SPI][ports] · [既有条件写回测试][releasetest]

## 7　参考资料与核验清单

**取证口径。** 本报告定向选取 2024–2026 年公开的论文、作者技术报告和项目官方文档，较早文献仅用于说明方法来源。文中将论文实验、作者自述的生产案例、供应商公开接口与 Ancrel 实测分别归因。未做跨供应商压测、线上 A/B 或系统性文献计量；矩阵的 ROI、成熟度和版本出口都是架构判断。

| 查证主题 | 一手资料索引 |
|---|---|
| 自改进与程序搜索 | Mouret & Clune（2015）[MAP-Elites][map]；Hu 等（2024）[ADAS][adas]；Yin 等（2024）[Gödel Agent][godel]；Yang 等、Wang 等（2024）[SWE-agent][swe]、[OpenHands][openhands]；Zhang 等（2025）[DGM][dgm]、[作者说明][sakana]；Novikov 等（2025）[AlphaEvolve][alpha]、[DeepMind 工业案例][borg]；Zhang 等（2026）[Hyperagents][hyper]。 |
| 离散优化与反思 | Yang 等、Guo 等（2023）[OPRO][opro]、[EvoPrompt][evo]；Opsahl-Ong 等（2024）[MIPRO][mipro]、[DSPy MIPROv2][miprodoc]、[BootstrapFewShot][boot]；Yuksekgonul 等、Cheng 等（2024）[TextGrad][textgrad]、[Trace][trace]；Agrawal 等（2025）[GEPA][gepa]。 |
| 评估、抽样与发布 | Dwork 等（2015）[Adaptive Data Analysis][holdout]；Johari 等（2015 年预印本）[Always Valid Inference][seq]；Gao 等（2022 年预印本）[Reward Model Overoptimization][goodhart]；Zheng 等（2023）[MT-Bench][judge]；Badertdinov 等（2025）[SWE-rebench][rebench]；[Hypothesis][hypothesis]、[PIT][pit]、[Istio][istio]、[Argo Rollouts][argo] 官方文档。 |
| 权限与沙箱 | [Docker rootless][rootless]、[seccomp][seccomp]、[gVisor][gvisor]、[Kata][kata]、[Firecracker][fire]、[E2B][e2b]、[Modal][modal]、[OPA][opa]、[Cedar][cedar] 项目说明。 |
| 耐久执行 | Stonebraker 等（2026）[数据工作流正确性][cidr]；Temporal [重放][temporal]、[消息][signals]、[公平性][fair]；Restate [日志][restate]、[外部事件][awake]、[复制][restcluster]；DBOS [架构][dbos]、[工作流][dboswf]；[Prefect][prefect]、[Inngest 执行][inngest]、[流控][flow]、[LangGraph][langgraph] 官方文档。 |
| 记忆与人工监督 | Shinn 等（2023）[Reflexion][reflex]；Wang 等（2023）[Voyager][voyager]；Zhao 等（2023，2024 修订）[ExpeL][expel]；Zhang 等（2025，2026 修订）[ACE][ace]；Mozannar & Sontag（2020）[Learning to Defer][defer]；Anthropic（2026）[实际自治观测][anthropic]；[GitHub 部署环境][ghreview]。 |

**内部复核入口**

- 实现与现场证据见 §2 的逐项链接。基线提交 `d26ca7a1` 与独立验收所用 `c1f2d4ee` 在三个 Python 包、schemas 和模板示例目录内无差异。[RFC][rfc] · [验收][accept]
- 五份正式线路契约分别定义 [CLI 信封](../schemas/cli-envelope.v1.json)、[任务](../schemas/rsi-task.v1.json)、[本体](../schemas/rsi-ontology.v1.json)、[评估](../schemas/rsi-eval.v1.json)、[发布](../schemas/rsi-release.v1.json)。八组[黄金向量][vectors]另有 [Python][pytestvectors] 和 [TypeScript][tsvectors] 消费者。
- 默认宿主与[模板 README][readme]、[操作技能][skill]、[walkthrough][walk]、[React 控制台][ui]交叉核对。本次 Python 复跑以锁文件和临时源码快照执行，未重跑完整 JS、浏览器及发行构建。Rule Studio 仓库零修改，仅从本工作区执行指定的只读 Git 状态检查，输出为空。

[cidr]: https://vldb.org/cidrdb/papers/2026/p9-stonebraker.pdf
[accept]: acceptance/v0.3-review.md
[rfc]: ../docs/rfcs/0002-ancrel-backend-and-rsi-template.md
[ontology]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/adapters/ontology.py
[cases]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/adapters/evidence.py
[readme]: ../examples/be.rsi-studio-template/README.md
[ddl]: ../packages/backend/python/task-runtime/src/ancrel_task_runtime/_schema.py
[store]: ../packages/backend/python/task-runtime/src/ancrel_task_runtime/sqlite_store.py
[storetest]: ../packages/backend/python/task-runtime/tests/test_task_runtime_store.py
[sse]: ../packages/backend/python/task-runtime/src/ancrel_task_runtime/sse.py
[streamtest]: ../packages/backend/python/task-runtime/tests/test_task_runtime_streams.py
[drafts]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/drafts.py
[drafttest]: ../packages/backend/python/rsi-kernel/tests/test_drafts_evaluation.py
[eval]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/evaluation.py
[commitad]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/adapters/commit.py
[releasetest]: ../packages/backend/python/rsi-kernel/tests/test_releases.py
[sandbox]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/sandbox.py
[tasks]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/durable_tasks.py
[sandtest]: ../packages/backend/python/rsi-kernel/tests/test_sandbox_catalog.py
[preview]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/preview.py
[journal]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/writeback.py
[hosttest]: ../packages/backend/python/rsi-studio-template/tests/test_durable_host.py
[handler]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/commands.py
[app]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/app.py
[cli]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/cli.py
[agentport]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/runtime.py
[gateway]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/agent.py
[offline]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/offline_agent.py
[adtest]: ../packages/backend/python/rsi-studio-template/tests/test_adapters.py
[redact]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/redaction.py
[boundtest]: ../packages/backend/python/rsi-kernel/tests/test_boundaries.py
[vectors]: ../schemas/golden-vectors/rsi-v1/README.md
[ui]: ../examples/be.rsi-studio-template/console/src/App.tsx
[pytestvectors]: ../tooling/catalog/test/test_rsi_vectors.py
[tsvectors]: ../tooling/catalog/test/rsi-vectors.test.ts
[catrt]: ../catalog/items/be.task-runtime.json
[catk]: ../catalog/items/be.rsi-kernel.json
[catt]: ../catalog/items/be.rsi-studio-template.json
[scan]: ../tooling/lint/leak/scan.mjs
[skill]: ../examples/be.rsi-studio-template/SKILL.md
[walk]: ../examples/be.rsi-studio-template/walkthrough.sh
[ports]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/
[durable]: ../packages/backend/python/rsi-studio-template/src/ancrel_rsi_studio_template/durable.py
[runner]: ../packages/backend/python/task-runtime/src/ancrel_task_runtime/runner.py
[sandboxport]: ../packages/backend/python/rsi-kernel/src/ancrel_rsi_kernel/ports/sandbox.py
[dgm]: https://arxiv.org/html/2505.22954v1
[adas]: https://arxiv.org/abs/2408.08435
[alpha]: https://arxiv.org/html/2506.13131v1
[holdout]: https://arxiv.org/abs/1506.02629
[sakana]: https://sakana.ai/dgm/
[borg]: https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/
[godel]: https://arxiv.org/abs/2410.04444
[hyper]: https://arxiv.org/abs/2603.19461
[swe]: https://arxiv.org/abs/2405.15793
[openhands]: https://arxiv.org/abs/2407.16741
[map]: https://arxiv.org/abs/1504.04909
[opro]: https://arxiv.org/abs/2309.03409
[evo]: https://arxiv.org/abs/2309.08532
[boot]: https://dspy.ai/api/optimizers/BootstrapFewShot/
[miprodoc]: https://dspy.ai/current/deep-dive/optimizers/miprov2/
[mipro]: https://arxiv.org/abs/2406.11695
[textgrad]: https://arxiv.org/abs/2406.07496
[trace]: https://arxiv.org/abs/2406.16218
[gepa]: https://arxiv.org/html/2507.19457v1
[goodhart]: https://arxiv.org/abs/2210.10760
[rebench]: https://arxiv.org/abs/2505.20411
[hypothesis]: https://hypothesis.readthedocs.io/en/latest/
[pit]: https://pitest.org/
[judge]: https://arxiv.org/abs/2306.05685
[istio]: https://istio.io/latest/docs/tasks/traffic-management/mirroring/
[argo]: https://argo-rollouts.readthedocs.io/en/stable/features/analysis/
[seq]: https://arxiv.org/abs/1512.04922
[rootless]: https://docs.docker.com/engine/security/rootless/
[seccomp]: https://docs.docker.com/engine/security/seccomp/
[gvisor]: https://gvisor.dev/docs/architecture_guide/security/
[kata]: https://katacontainers.io/
[fire]: https://firecracker-microvm.github.io/
[e2b]: https://e2b.dev/
[modal]: https://modal.com/docs/guide/sandboxes
[opa]: https://www.openpolicyagent.org/docs
[cedar]: https://docs.cedarpolicy.com/auth/authorization.html
[temporal]: https://docs.temporal.io/workflows
[signals]: https://docs.temporal.io/encyclopedia/workflow-message-passing
[fair]: https://docs.temporal.io/develop/task-queue-priority-fairness
[restate]: https://docs.restate.dev/ai/patterns/multi-agent
[awake]: https://docs.restate.dev/develop/python/external-events
[restcluster]: https://docs.restate.dev/server/clusters
[dbos]: https://docs.dbos.dev/architecture
[dboswf]: https://docs.dbos.dev/python/tutorials/workflow-tutorial
[prefect]: https://docs.prefect.io/v3/concepts/work-pools
[inngest]: https://www.inngest.com/docs/durable-execution/durable-workflows
[flow]: https://www.inngest.com/docs/durable-execution/flow-control/concurrency
[langgraph]: https://docs.langchain.com/oss/python/langgraph/interrupts
[reflex]: https://arxiv.org/abs/2303.11366
[voyager]: https://arxiv.org/abs/2305.16291
[expel]: https://arxiv.org/abs/2308.10144
[ace]: https://arxiv.org/html/2510.04618v3
[defer]: https://proceedings.mlr.press/v119/mozannar20b.html
[anthropic]: https://www.anthropic.com/research/measuring-agent-autonomy
[ghreview]: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
