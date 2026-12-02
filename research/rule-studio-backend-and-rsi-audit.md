# Rule Studio 后端与 RSI 架构审计

供 RFC-0002 决策使用 · 2026-12-02 · 静态源码审计

**建议 Wave 2a 先发布可恢复任务与事件契约，再用一个无业务数据的宿主验证 RSI 全环。** Rule Studio 有可移植的行为证据：工作项只有一个活动执行、任务状态与事件同事务、草稿按基线修订、发布绑定人看到的预览。最值得复用的是这些可测试的不变量。现有实现依赖同机 SQLite、共享路径、用户登录态和 macOS 策略。它支持单机多执行者竞争，但源码没有给出多节点故障切换或吞吐量保证。把“效果未验证”作为正式评估结果保留下来，同样重要。

## 1. 审计快照与技术基线

| 项目 | 核对结果 |
|---|---|
| 源 | `/Users/jecosine/Projects/jws/rule-studio`，HEAD `cf2c47642e0bffc8fc52cf955dc34150a9cfa69e`，committer 时间 **2026-12-02 18:22:58 +09:00**。SHA 来自 `rev-parse HEAD`，时间来自同一 SHA 的 Git commit 对象头（只读解压）。 |
| 对照 | Ancrel 基线 `a7312ca`。任务中给出的 `0001-ancrel-architecture.md` 在此版本不存在。实际采用 `docs/rfcs/0001-ob-foundry-ecosystem.md:32–47,276–295,340–361`。前端审计 `research/rule-studio-frontend-audit.md:14,33–37` 基于更早的 `4cc384c`，本文重新核对协议。 |
| 范围 | 全部 67 个 `backend/app/*.py`（39,011 LOC），测试及夹具 32 个 Python 文件（13,221 LOC）。逐文件计数见附表。`README.md:32`、`AGENTS.md:17`、`Makefile:3–33`、Phase 1 契约和七份提案说明设计意图。源码树无顶层 `CLAUDE.md` 或独立 `bin/`、`cli/` CLI 实现。只读取源码、文档及仓库元数据；没有打开运行库、真实样本、凭据或用户会话，没有启动服务或运行测试。 |

**源工作树状态原始记录。** 两次运行 `git -C /Users/jecosine/Projects/jws/rule-studio status --short`，设置 `GIT_OPTIONAL_LOCKS=0` 避免可选索引刷新。以下两个空输出块分别是审计首尾的完整 stdout（退出码均为 0，均为 0 字节）。

开始

```text
```

结束

```text
```

### 运行栈与部署单元

| 层 | 已锁定或可定位的事实 | 运维含义 |
|---|---|---|
| 语言、构建 | `backend/.python-version:1` 选 3.12，`backend/pyproject.toml:1–41` 声明 Python ≥3.12、Hatchling wheel、uv 依赖组，发行版 0.1.0。`backend/uv.lock` 有 38 个 package 记录。 | 发行版版本、`main.py:138` 的 HTTP API 元数据 0.3.0、receipt schema 1 是三条独立版本轴。 |
| API 与验证 | FastAPI 0.165.0、Starlette 1.10.0、Uvicorn 0.54.0、Pydantic 2.14.4、HTTPX 0.28.1。其余直接依赖 jsonschema、PyYAML、ruamel-yaml、xlrd 分别验证工具输出、解析包、保留配置格式、读取表格。 | 同步请求处理和 asyncio 流/子进程混用。`main.py:115,187` 定义生命周期与 `/api/v1`，`models.py:163` 等定义输入；输出还有字典和 TS 手写联合类型。 |
| 存储 | 标准库 `sqlite3`，`db.py:806–845` 每次调用建连、提交/回滚、关闭。尝试 WAL，`busy_timeout=5000`，写事务 `BEGIN IMMEDIATE`。没有异步 SQLite 驱动或连接池。`config.py:35–55` 默认 DB 在 backend/var，发布归档在 exports，均可覆盖。 | 大型账本、样本、下载件和试跑结果在外置文件系统，DB 记录指针、完成标志和 SHA-256。源库、数据卷、目标仓库是三个独立的持久化边界。 |
| 执行与交互 | `agent_runtime.py:19,35,254,279,447` 提供 Session、Adapter、Offline、ACP、AppServer；`acp_client.py:114` stdio JSON-RPC，`codex_provider.py:277` 管理 Codex app-server 连接，`acp_tools.py:517` 提供 stdio MCP 服务；DSH 有独立 home/config 合并。 | ACP 或 app-server 用于驱动代理会话。MCP 暴露宿主工具。外部代理还可通过 HTTP CLI 操作同一宿主。三者的身份、重连、取消语义不同。 |
| CLI 与测试 | `pyproject.toml:20–32` 暴露 `rule-studio = app.cli:main`、`rule-studio-backend = app.main:run`。argparse + 同步 HTTPX；pytest 9.2.0、pytest-asyncio 1.5.0，function 事件循环。`tests/conftest.py:4` 隔离 DB、数据目录、DSH home。 | 测试有 HTTP 客户端、临时 SQLite/目录、模拟 stdio 子进程和有条件的本机集成路径。表内 224 个 test 函数是静态定义数量，不能作为本次通过数。 |

以下无仓库前缀的 `*.py` 默认相对 Rule Studio 的 `backend/app/`；`tests/` 相对 `backend/`。Ancrel 路径另标。行号固定于上述快照。

```text
浏览器工作台 ── REST / POST 聊天 SSE / GET 任务 SSE ──┐
外部 Agent ── Rule Studio skill → argparse CLI → HTTP ─┴─ FastAPI / 领域服务
                                                           ├─ SQLite：指针、租约、事件、决定
                                                           ├─ 外置卷：快照、账本、草稿、回测
                                                           ├─ runner → ACP / Codex app-server → Agent
                                                           │           └─ MCP 工具 → 宿主服务 / run socket
                                                           └─ 人审发布 → 版本归档及可选目标文件替换
```

`frontend/src/api/client.ts:2034–2063` 消费聊天；`frontend/src/api/rsiClient.ts:2016–2050` 重连任务时带游标。Skill 与 MCP 是两种实际入口。内置 Agent 可以直接调用 scoped tool，不要求每次执行一次 shell CLI。

## 2. Rule Studio RSI（Agent 经 CLI 修改本体）闭环

下图沿一次“来源组 → 规则修改 → 发布”的真实路径展开。每次跨边界都带回一个可重读的 ID；同一提案可以关联多个来源组。

```mermaid
sequenceDiagram
    participant U as 人工审阅者
    participant C as 外部 Agent / CLI
    participant H as 宿主 API
    participant W as Runner / 内置 Agent
    participant S as SQLite / 产物卷
    participant T as 目标工作区
    C->>H: 拉取回流，保存 scope_id
    W->>S: 完整快照 → 清洗候选及证据
    U->>H: 复核并采纳清洗版本
    C->>H: 按来源组创建规则线程
    W->>H: scoped tool 提交提案
    C->>H: backtest run，取得 task_id/run_id
    W->>S: 分层成绩单、摘要、事件 seq
    U->>H: 获取 release preview
    H-->>U: 文件 Diff、退化样本、preview_id
    U->>H: 确认该预览及是否写回
    opt 授权写回且目标摘要匹配
        H->>T: 替换单个允许的目标文件
    end
    H->>S: 记录 release 及可重读回执
```

### 2.1 可变对象、所有权与血缘

| 对象与标识 | 存储、变更单位、与下游的关系 |
|---|---|
| scope → snapshot → cleaning revision | `db.py:255–298,492–538`。日期范围、时区及来源界定 scope；再次拉取可生成同 scope 的新 snapshot。`raw` 指所选原始基线，清洗 revision 记录基础快照、账本和版本；`scopes.accepted_clean_revision` 是可变指针。产物通用表有 `parent_artifact_id`、scope/task/run、relative_uri、hash、bytes 和 complete（`db.py:422–445`）。 |
| 业务规则、词表、提案、release | `db.py:52–104,202–249`；规则带 stage、稳定 rule ID 和来源，品牌表独立。线程承载证据和消息。`backtest_task.proposal_digest:61` 将 source、stage、动作、候选规则/词表、编译结果、保护用例绑定到摘要。`service.py:1095–1125,1162–1176` 在发布记录中保存来源、完整规则/词表快照、消息、Diff、回测和写回文件。 |
| 清洗/统计预设、草稿 | `preset_packages.py:60,84,257,344,379`，`stat_packages.py:34,216`。版本以 `preset_id@version` 查找，正式文件包有 manifest/内容摘要、`based_on`、默认选择；清洗包由 PRESET.md、pipeline.yaml 等组成，统计包由 PRESET.md、stats.yaml 和可选脚本组成。`preset_drafts.py:355,498,526` 的 draft_id、thread_id、base_version_ref、整数 revision、content_hash 跟踪尚可编辑的文件集。保存为新版本与切换默认是独立决定。 |
| 聚类、评估与运行配置 | `cluster_store.py:19–27,140,257` 以 scope 内版本、基础清洗 revision 和账本追溯分组，单 scope 至多一个 accepted。`cluster_api.py:261–300` 固定 `scope_id / cleaning_revision_id / cluster_revision_id / group_ids`。`agent_profiles.py:353,408,474` 和 `dry_run_profiles.py:28–54` 管理运行时、步骤、抽样与预算。运行配置是复现实验的输入，凭据引用不进入待发布的业务规则。 |

### 2.2 证据如何成为修改请求

1. `reflux_live.parse_and_slice_date_range:1328` 将复核日期范围切窗，`normalize_raw_snapshot_records:1430` 归一化、保留冲突，`pull_reflux_snapshot:2114,2474–2564` 把原始 JSONL、窗口响应、失败/重复清单、资产索引写入同卷 staging，校验后 rename。部分成功也有记录；`tasks.assert_snapshot_baseline_eligible:596` 阻止将不完整快照设为基线。
2. `cleaning.classify:71` 和 `cleaning_pipeline.run_deterministic_phase:1088` 对服务异常、人工结论矛盾等给出 `valid / excluded / needs_verification`。`effective_record:177` 合成有效视图，原始快照仍可复核。疑难样本经 `clean_agent.validate_output:180`、`submit_case_judgments:1668`，人工通过 `submit_cleaning_reviews:2355` 复核；`accept_cleaning_revision:2535` 才前移指针，`rework_cleaning_revision:2748` 可建立返工任务。
3. `cluster_store.select_cases:195` 选择有效错例；`cluster_agent.submit:225` 与 `cluster_store.validate:82` 约束提交的分组与证据。`cluster_api.to_thread:261` 核对清洗账本摘要，拒绝 non_rule 组进入改规则线程，其他组可合并到同一提案，保存样本到增量套件；非规则问题可由 `cluster_export.ExportExecutor:71` 导出。旧诊断仍由 `acp_router.diagnose:203` 和 `acp_tools.py:76–107` 提供。这样能区分“存在坏例”和“应当改规则”。

### 2.3 CLI、Skill、ACP 和 MCP 各自承诺什么

| 环节 | 可观察的动作和结果 |
|---|---|
| 发现能力、定位范围 | 根 Skill 与包内 `backend/app/skills/optimization/SKILL.md` 逐字节相同。`skills/rule-studio-optimization/SKILL.md:8–38` 要求先读版本与同版本 contracts，再绑定 scope、base、预设及 actor。`cli.load_skill_text:360` 可离线读取包内说明。`reflux pull --date DATE --json --wait`、`batch show SCOPE`、`batch stats SCOPE --revision raw` 均以 `rule-studio` 开头。 |
| 读写候选、试算 | `clean preset draft open PRESET --reuse` → `draft show/diff` → `draft chat DRAFT --message …` → `clean preset dry-run SCOPE --draft-id DRAFT`；统计包有对应 `stats preset draft`。`preset_drafts.call_tool:804` 把 Agent 的读取/更新/试跑转换成有校验的宿主操作。人工保存版本并决定默认。`rules_cli.install:4,command:51` 则提供 `chat start --cluster … --group …`、`backtest run PROPOSAL`、`release preview PROPOSAL` 和带预览 ID 的人工 publish。 |
| 传输与退出 | `cli.py:24–61,113,176–214,2261–2376`。`--base-url` / `RULE_STUDIO_URL` / loopback 默认，写操作可传 `Idempotency-Key`，`X-Actor` 来自参数、环境或默认 user。普通 `--json` 输出一个对象，跟随任务日志输出逐行 JSON，诊断走 stderr。0 成功、2 输入问题、3 等待介入、4 不可用、5 任务失败、6 冲突、7 授权失败。任务 receipt 的 `schema_version, ok, scope_id, task_id, run_id, state, next` 让调用方按状态继续；错误带 `error.code/message/retryable/details`（`tasks.py:121–190`）。并非所有 HTTP 异常都采用同一 envelope（`main.py:146–175`）。 |
| 身份边界 | `SKILL.md:23–28` 要求外部代理标识为 `agent:<name>`，`runtime_api.human_only:37`、`preset_drafts.save:556`、`service.publish_proposal:925` 对人工操作另行检查。actor 是本机信任约定；HTTP 头不能证明登录者身份。另有真正的草稿工具绑定：`preset_drafts.tool_context:594,authorize:625` 将 thread、draft、kind 与秘密值比对；工具能力仅在会话内有效。 |
| 内置 Agent 和交付不确定 | `acp_client.py:373,406,522,533–569,775` 处理 initialize、建/续 session、prompt、updates、permission 和投递状态；`codex_provider.Connection:277` 为另一传输实现。`acp_tools.session_schemas:426,call_tool:447,serve:517` 按上下文选择 schema，Pydantic 验参；任务工具转交 run socket，草稿工具调用宿主方法。`agent_runtime.Adapter:35` 接受操作 ID/fence，`agent_executor.AgentRun:51` 校验并提交输出。断开且投递结果未知时先对账，不能把一次网络重试等同于一次业务提交。 |

### 2.4 草稿和沙箱的隔离边界

`preset_drafts.open_draft:355` 从已知包版本生成草稿和会话。`update:498` 检查 `base_revision`、验证整个候选文件集；`record_change:526` 保存修改人、Diff、revision 和内容摘要。桌面编辑可能绕开工具写草稿目录；`_audit_disk` 一带（`preset_drafts.py:248–332`）比对磁盘与已接受文件树，记录外部差异，恢复受控基线。`save:556` 写正式包，`discard:584` 结束草稿。它解决的是文件版本隔离，不能单靠一个目录隔离恶意脚本。

`preset_drafts.dry_run:668` 冻结输入；`dry_run_profiles.py:20–46` 有 skip/sample/all、抽样种子、默认 50 案例/600 秒，`dry_run_agent.freeze:30,select_cases:80,result:385` 记录选择、截断和结果。skip 可同步计算，sample/all 可以挂任务并产生试跑产物；`stat_dry_run:791` 返回统计预览，工具回报 `artifact_id=null`。这些预览不会推进 accepted 指针。

把领域回测引擎 `sandbox.run_proposal_backtest:255` 与 OS 进程隔离分开选型。清洗脚本在临时工作目录，以隔离 Python 模式、最小环境、独立进程组运行，到期终止进程组（`cleaning_engine.py:61–119`）；离线清洗草稿在非 Darwin 明确拒绝。`codex_provider._launch_prefix:163–189` 在支持路径上加 macOS 文件写/网络策略，不同平台和运行模式的边界有差别；统计脚本 `stat_scripts.evaluate:14` 复用前缀与超时，但没有同一前置平台检查。`local_replay.prepare:44,predict:158` 还依赖目标服务源码、配置、运行环境和缓存副本。未见这些通路一致执行 CPU、内存、文件总量、输出字节和全局并发硬配额。模板应要求沙箱先声明可强制的能力，再接收相应工作。

### 2.5 差分、回测与审查门槛

- 文件层，`compiler.compute_unified_diff:99`、`preset_packages.file_diffs:496,compare_files:523` 展示逐文件和步骤差异；记录层，`cleaning_pipeline.compute_cleaning_diff:2289` 比较账本，`stats_diff.compute_scope_stats_diff:243` 解释统计口径、范围与分母变化。审查页应同时保留原值/候选值、输入集合、评估口径。
- Phase 1 文档描述增量/历史双层。P4 实现 `backtest_task.build_suites:80` 另设 **scope_guard**：来源组 UUID 属 incremental，同一清洗版本中其他当前判对样本属 scope_guard，原有必过样本属 historical_guard。`select_guards:115` 允许显式限定覆盖；`summarize:223` 分层汇总 fixed/regressed/unchanged，配对回放还含 uncertain；跨层可有同一 UUID，`release_preview.fixed_case_count:71` 对保护用例去重。
- `BacktestExecutor.execute:298` 校验 scope、活动版本及 proposal hash，冻结统计口径、套件摘要和分批指纹，可从匹配 checkpoint 续跑。模拟、remote_url、local_replay 三种引擎证据强度不同：`mark_unevaluated:30` 使内置模拟器对非词表提案明确返回 not_evaluated、空指标；`replay_checks.evaluate:24,356–386` 使用基线/候选重复采样、投票差阈值和不确定率。允许忽略的检查会留下 violations 和 untrusted。缺失或不可信指标不能解释为零回归。
- `release_preview.latest_result:16–68` 核验来源回测为最近成功 run、产物完整且 hash/规则版本/提案匹配；`material:78` 给人展示 Diff、回测摘要、退化 UUID、目标文件；`service.py:939–958` 对未验证要求显式确认。当前政策允许人工接受未验证结果；回归清单是审查输入，未见统一的“任何退化自动拒绝发布”规则。组织级门槛应独立版本化，写入批准记录。

### 2.6 长任务、流式观测与人在回路

一次任务有稳定 `task_id`，每次尝试有独立 `run_id/attempt`。任务可先处于 draft；执行从 queued 经 running 到 succeeded/failed，也可进入 waiting_input、恢复，或经 cancelling 到 cancelled。`tasks.py:37–52` 列出转换，`db.py:322–357` 的部分唯一索引从存储层阻止同任务有两个活动 run。`TaskRunner.claim_run:684,claim_next_run:747,renew_lease:817` 事务认领、检查依赖、到期时间和递增 fence；默认租约 30 秒、心跳 5 秒。`RunContext._assert_fence_in_tx:84` 检查 owner/fence，`finalize_in_tx:208` 将结果与终态一起提交。失去租约的旧执行者不能在新 fence 下完成 DB 提交。`recover_expired_leases:835` 回收运行中租约或结束正取消的执行；`serve_forever:1088` 周期恢复，FastAPI 还有作用域较窄的调度循环（`main.py:72–135`）。

| 路径 | 耐久性和客户端行为 |
|---|---|
| 任务事件 | `tasks.append_event:249` 在同一事务更新 task.last_event_seq 并插入事件，以 `(task_id,seq)` 为主键，可选 dedup_key。`task_deltas.py:12–35,57,172` 将文本按 2 KiB / 250 ms 合并，mmap、flock 和数据库 offset 协调同机进程；非 delta 事件先结束窗口。`main.api_get_task_events:535` 支持 JSON 补页和 GET SSE，取请求游标与 Last-Event-ID 的较大值，按 seq 升序发 `id/event/data`，终态追平即关闭。客户端须按 task 和 seq 去重。 |
| 聊天事件 | `acp_router.chat_events:668,send_stream:1040` 的 POST SSE 推送含 type 的 data 帧；`frontend/src/api/client.ts:573,2109–2212` 消费 step、delta、question、proposal、done 等。`acp_router.save_message:292`、`codex_chat.import_history:72`、`chat_questions.py:42` 支持读取已保存消息/问题，当前聊天流没有任务流同款的逐帧持久 seq。重连后重取转录与问题，不能承诺精确重播每个字。 |
| 取消与重试 | `tasks.cancel_task:1183`、`RunContext.check_cancelled:109`、`AgentRun.watch:494` 处理未认领任务与运行中的协作取消；`tasks.start_task_run:990` 区分 resume/restart。`tasks.py:193–246` 按(endpoint,key)持久化请求摘要、状态和回执，内容不符报 409。`tasks.enqueue_automatic_resume:957` 及 `main.py:99–112` 表明自动续跑与手工重试并存。外部调用已发生但响应未知时，仍须按 operation/产物核对副作用。 |
| 人类提问、决定 | `agent_questions.AgentQuestion:43,from_wire:161` 规范化原生单/多选与多字段问题。聊天的 `Store.open:47,answer:84` 绑定 thread/message，UI 通过 `acp_router.py:990–1018` 取卡片、答复、查看待处理项。任务走 `AgentRun.open:292` → `tasks.create_intervention:1329`，保存 upstream request、run/fence、选项、期限和通知记录，进入 waiting_input。`respond_to_intervention:1613` 在事务内验证仍为当前等待的 run、答复有效及期限，`resume_questions:1474` 续跑；过期不默认批准。原生问题的等待可配置为无限期（`models.py:69`）。回答业务问题、同意一次运行时权限、批准发布是三个不同的决定。 |

### 2.7 预览、文件提交与回滚

1. `release_preview.create:103,verify:127` 为草案创建 900 秒预览，并把展示材料、活动版本、下个版本及候选内容摘要绑定到 ID。重交成功的同一预览直接返回已存 receipt；过期、目标文件变化或材料变化返回 409。冲突检测采用内容摘要、revision、`if_base` 等不同形式；未见贯穿所有资源的 HTTP ETag/If-Match 契约。
2. `service.publish_proposal:925` 在 `BEGIN IMMEDIATE` 内验证 actor、预览和未验证确认。默认只创建版本及归档；`writeback_to_repo` 另行授权。`writeback.patch_rule:35,target_path:77,prepare:91` 要求匹配唯一规则区块、限制目标类型及路径，并提供逐字节内容对应的前置 hash 和 unified diff。`replace_file:127` 重读 hash，在同目录写临时文件、flush/fsync、保留模式、`os.replace`。整个流程不提交或推送目标 Git 仓库。
3. `service.py:1140–1177` 用 ExitStack 注册异常补偿，写归档、可选替换目标、保存 release/receipt、commit 后撤销补偿。**原子性只覆盖 SQLite 事务和单文件各自的提交。** 进程异常退出不会执行 Python 补偿；文件检查与替换间也没有其他编辑器共同遵守的 CAS。应把每次外部写的前后摘要、意向、阶段和恢复证据记入独立日志，恢复时保留目标已有的新改动。
4. `service.rollback_to_release:1230–1444` 读取旧快照恢复内部 rules/brands，追加新的 rollback 版本，事务结束后重新导出。它没有反向写回先前修改的目标文件，且 `main.py:298–303` 的回滚入口未采用发布入口相同的 actor 检查。模板应区别“恢复内部内容”“撤销宿主部署”“回退聊天分支”（`chat_controls.rewind:132`），分别定义授权、冲突条件与可重试性。

## 3. 高可用、高并发瓶颈与领域耦合

下表的影响是静态推断。表中验证方法是 Wave 2 的验收建议，本次未施加负载或注入故障。

| 现状及证据 | 故障或扩容影响 | 抽取时应验证的契约 |
|---|---|---|
| 每次 `list_task_events:2002` 都调用 `ensure_initialized`；后者执行 DDL/迁移检查及 seed（`db.py:848–938`）。SSE 每个订阅者在无通知时等待 0.15 秒再次读库（`main.py:557–577`）。 | 空闲的 N 个订阅者约触发 N/0.15 次读批次/秒，另有连接和初始化开销；这是代码推算，不是 QPS 实测。WAL 与 busy timeout 缓和读写冲突，但同一库内写者串行，发布还在写锁内执行文件 I/O。 | 迁移移出热路径。压测订阅数、写者数、事件大小和慢客户端；记录 p95/p99 可见延迟、忙锁率、队列深度、重连补页开销。 |
| `TaskEventBus:75`、`task_runner.py:1111–1134`、`acp_router.schedule_answers:977` 持有进程内等待者、后台任务、恢复协程；`codex_chat.chat_lock:17` 是文件锁。 | 共享同一 DB 的另一进程可轮询读到已提交事件，但收不到本地唤醒。节点间还需共享产物和文本窗口；仅把 API 复制为多个实例会分裂会话与可见状态。 | 持久日志作为事实源，以跨实例通知减少轮询；通知丢失后按 seq 补读。测试订阅者换节点、worker 宕机及终态恰逢重连。 |
| `claim_run:684` + fence + `db.py:353` 已防同任务重复认领；`schedule_inprocess_run:1114` 按 run 启协程。`reflux_live.py:1702` 有网络退避，任务可自动续跑。 | 单 run 互斥不限制不同任务风暴；多处重试可能放大服务调用。DB fence 不撤销已发出的模型请求及文件写。 | 按租户/提供方设并发、总尝试和预算，过载返回可解释的 retry-after；支持持久 operation ID 和副作用去重。计量重投次数、过期租约、重复外部调用。 |
| `tasks.py:193` 幂等键可选，作用域为 endpoint + key；`release_preview.verify:127` 则按预览 ID 重放。`cluster_api.accept:221` 的 if_base 可省略；`cleaning_pipeline.py:2610–2637` 有基线回退校验。 | 不同命令的重试/冲突保证不等价，尚未形成组织租户隔离契约。外部 CLI 只发 HTTP，但桌面 MCP `codex_provider.py:107–139` 与 `acp_tools.py:447–517` 会进入本地宿主/存储边界。 | 公布每个写动词的 precondition、幂等域和过期策略；CLI/MCP/UI 复用同一认证主体与命令处理器。测试重复请求、过期批准、两个不同编辑者保存同一基线。 |
| `credentials.py:46,88–162,194,232` 使用 macOS Keychain；备用密文位于外置卷，主密钥仍在 Keychain。`fernet.py:11,46,53` 调用 CommonCrypto。`redaction.py:15,41,75` 屏蔽已登记值、部分模式和跨 chunk 输入，`tasks.py:264–280` 在写事件前脱敏。 | 两个进程不共享已知值列表；未知格式、产物文件、上游转录、进程环境和临时目录具有各自的数据边界。主密钥及运行环境绑在一台主机。 | 抽 `SecretProvider` 和按目的地定义的数据最小化；用合成哨兵覆盖日志、事件、错误、诊断包、子进程。组织部署接 KMS/密钥管理服务，轮换与撤销逐节点生效。 |
| `main.py:177–185` 的 CORS、CLI 的 actor 元数据以及部分 human-only 检查适合本机；`cleaning_engine.py:61` 收集 stdout/stderr，超时和进程组与平台沙箱分别生效。 | 迁移为共享服务后，需要独立的主体证明、租户与资源授权。Wall-clock 上限无法约束峰值内存、磁盘或输出。 | 在入口验证身份，授权绑定主体、scope、动词、revision 与时效。隔离执行池验 CPU/RAM/PID/字节/网络策略，缺少所需能力时拒绝调度。 |
| `tasks.append_event:249` 可带 correlation_id，artifact 有 task/run/hash；`release_preview.py:78` 有评估和文件关联。`error_ux.py:120,593` 有结构化错误分类。 | 局部链路能重建，但未见跨 HTTP→队列→工具→提供方→回写的统一 traceparent/trace_id、端到端 SLO、日志保留策略；`service.py:1152–1176` 的进程崩溃可能留下外部与 DB 分歧。 | 贯通 trace、命令、run、外部 operation 和批准 ID。记录决定者、策略版本、输入/输出 digest 与恢复动作；用出站写日志、reconciler 及对账告警覆盖半完成状态。 |
| `TaskRunner.__init__:650` 内建 backtest/export，`agent_kinds.register_agent_kind:40` 验证特定工具名，`db._ensure_schema:848` 直接引入 cluster schema，`config.py:8–32`、`local_replay.prepare:44` 指向具体目标形状。 | 抽整文件会把回流数据、分类法、固定挂载、编译目录和本机登录带进每个宿主。 | 分离任务类型注册表、证据/本体/评估/部署适配器；用没有任何 Rule Studio DTO 的第二宿主验证依赖方向。 |

## 4. 四层后端与 RSI 提取清单

LOC 表示指定符号的物理跨度，或明确标出的整文件行数；同一源码可能支持多项行为，不能相加估算工期。耦合度衡量行为对现有领域/部署的依赖，难度同时考虑并发和恢复语义。下列 `be.*` 均为提议 ID。

| 层 / 项 | 来源与规模 | 耦合 / 难度 | 建议落点及验收不变量 |
|---|---|---|---|
| 1 · 租约任务与恢复 | `task_runner.RunContext:60` 252 行、`TaskRunner:647` 458 行；`db.py:322–357` | Med / 高 | `packages/backend/python/task-runtime`（`be.task-runtime`）。提取认领、心跳、fence、终结、checkpoint；Executor 通过注册注入。死 worker 的过期提交失败，同 task 至多一个活动 run。 |
| 1 · 事件日志与 SSE | `tasks.append_event:249` 68 行，`main.api_get_task_events:535` 49 行，`task_deltas.py` 182 行 | Med / 中高 | 首版随 task-runtime，协议可单列。游标仅对 task 有效，覆盖重连、重复、分页追尾、终态；mmap/本机 bus 为可替换实现。 |
| 1 · 事务、幂等与错误 | `db.get_conn:816/get_write_conn:831` 12/15 行，`tasks._check_idempotency:193` 27 行，`build_error_receipt:121/build_receipt:170` 25/21 行 | Low / 中 | SQLite repository adapter 和独立 transport schema。状态/事件/回执同事务，键冲突返回稳定错误。把业务错误翻译放在边缘，去掉初始化/种子副作用。 |
| 1 · 凭据与流式脱敏 | `credentials.py` 254 行、`redaction.py` 97 行、`fernet.py` 62 行 | Med / 高 | 后续 `packages/backend/python/secret-provider`；先提接口与合成泄漏测试。Keychain/加密文件是平台插件；上游凭据只在受控的子进程启动点解析。 |
| 2 · 本体版本库 | `preset_packages.digest:60/store_version:379/file_diffs:496` 5/15/25 行，`tasks.record_artifact:1843`；`db.py:422` | Med / 中 | `packages/backend/python/rsi-kernel` 的 Artifact/Revision store。以不可变 payload digest、parent、scope、schema、外部 URI 和 CAS head 建模；保留业务自有序列化器。 |
| 2 · 草稿与试跑 | `preset_drafts.open_draft:355/update:498/record_change:526` 56/19/28 行，`dry_run_agent.py` 537 行 | High / 高 | kernel 的 DraftStore/SandboxRunner。检查 base_revision、捕获外部编辑、冻结输入，再把执行提交给受限 worker。试跑可产出 artifact，但不得更新正式 head。 |
| 2 · 差分与评估门禁 | `backtest_task.build_suites:80/summarize:223` 33/47 行，`replay_checks.py` 391 行 | High / 高 | kernel 的 Diff/EvalGate。通用层处理证据标识、输入指纹、trust、指标、覆盖与 policy decision；每个宿主定义样本分层、指标和阈值。缺证据必须可表示。 |
| 2 · Agent CLI 与运行时 | `cli.RuleStudioHTTPClient:176` 169 行，`agent_runtime.Adapter:35` 217 行，`acp_tools.call_tool:447` 68 行 | Med / 高 | 语言中立控制面契约 + Python 执行器插件。发现能力、结构化命令、提交/恢复/取消/结果不明；MCP 与 CLI 均映射到同一命令，提供方细节留在 runtime adapter。 |
| 2 · HITL | `agent_questions.AgentQuestion:43` 116 行，`chat_questions.py` 104 行，`tasks.respond_to_intervention:1613` | Med / 中高 | kernel 的 Question/Decision store。提问、权限授予、发布批准各有 schema；绑定被审批对象的版本与主体，记录 deadline 和失效，重连可读未决请求。 |
| 2 · 写回与恢复日志 | `release_preview.material:78/create:103/verify:127` 23/22/22 行，`writeback.replace_file:127` 26 行，`service.publish_proposal:925/rollback_to_release:1230` 253/215 行 | High / 高 | kernel 的 Preview/Approval/WritebackJournal 加宿主 CommitAdapter。复用预览指纹/回执语义；补足崩溃后对账、可条件补偿与挂起冲突。 |
| 3 · 宿主蓝图 | `agent_kinds.AgentKindSpec:24` 11 行，`rules_cli.py` 97 行及根 Skill 170 行展示扩展面；Ancrel 已有前端包 | Med / 中高 | `be.rsi-studio-template`，kind `service-template`。交付能独立运行的合成宿主、CLI/HTTP 契约和故障验收样例。不要把单机参考部署宣传为 HA。 |
| 4 · 排除的执行与数据 | `cleaning_pipeline.py` 3,322 行，`cleaning_engine.py` 512 行，`reflux.py/reflux_live.py` 1,241/2,644 行，`seed_data.py` 1,248 行 | High / 留在宿主 | 保留侵权分类、人工结论别名/优先级、词表、业务 SQL、上游 API、合成及真实业务样本。通用工程能力只能从这些入口下方剥离。 |
| 4 · 排除的规则及模型知识 | `compiler.py` 192 行，`local_replay_driver.py` 456 行，`cluster_agent.py` 311 行，`clean_agent.build_prompt:89`，`cleaning_presets/**` 和 `stat_presets/**` | High / 留在宿主 | 提示词、目标仓库布局、特定回放和对照实验、商标规则、统计预设归原产品。Ancrel 示例用原创合成内容验证同样的 SPI。 |

### 宿主模板的实例化边界

| 新产品需要实现的接口（建议） | Prompt / Workflow / Policy / Eval Studio 可怎样替换 |
|---|---|
| `OntologyAdapter` 定义资源 ID、规范化、验证、Diff、不可变修订与引用 | Prompt 用文本和变量 schema；Workflow 用 DAG 与合法边；Policy 用规则集；Eval 用数据集 manifest 和评分器引用。 |
| `EvidenceAdapter` 与 `Evaluator` 生成显式 suite、调用受限 dry-run、返回逐样本结果、覆盖和信任级别 | 四者分别回放回答、执行合成 DAG、重算策略决定、对照评估基线。由宿主声明外部依赖、预算与可重复性。 |
| `DomainVerbPlugin` 声明动词、输入输出 schema、所需能力及人审动作 | 对外 CLI 有 `inspect / draft / diff / evaluate / preview` 等通用意图，领域动作在 namespaced plugin 内。服务器决定权限；同一动词有同一幂等与错误语义。 |
| `CommitAdapter` 与 `ApprovalPolicy` 声明预检、条件写、结果查询、撤回能力及审批要求 | 可部署到版本库、图存储、策略注册表或评估目录。只能“生成新修订”的适配器要明确区分内部回滚和外部撤回。 |

参考宿主依赖方向为 UI/CLI/MCP → 协议 → 命令处理器 → kernel → 领域与存储端口。`WorkspaceShell` 承载浏览/审查，`DataTable` 显示证据与逐样本对照，`UnifiedDiffBlock` 展示确定版本间差异，`EventList` 按 seq 展示进度，`Transcript` 呈现交互与待回答项。产品 UI adapter 将 DTO 转成组件 props；`@ancrel/client-core` 只负责 HTTP、POST 流、SSE 解码与订阅（Ancrel `packages/frontend/client-core/src/index.ts:1–4`）。前端不导入任何后端包。模板 README 应列明默认部署的故障域、数据目录、身份与 sandbox 能力，且示例从一条证据走到一次批准、一个可恢复的发布结果。

## 5. Polyglot 边界与 Ancrel Catalog 接入

**结论：v1 schema 已支持 `be.*` 和 `service-template`；发布路径仍有 Wave 1b 专用逻辑。** 仅创建描述符和 export 能走通 model 分支，无法据此认定网页、CI 和 release 验证全部通过。

| Ancrel 事实（路径相对 Ancrel） | 对真实条目的要求 |
|---|---|
| `docs/rfcs/0001-ob-foundry-ecosystem.md:276–295` 与 `packages/backend/{python,go,ts,rust}/README.md:3–7` 规定四种原生 workspace。目前这四个目录是预留位置。 | Python 建 uv workspace、PyPI `ancrel-<name>`、导入 `ancrel_<name>`。Go 用原生 module、多 package，Rust 用 Cargo workspace；TS 后端加入 pnpm workspace 须经 ADR。分别运行 uv/pytest、go test -race、cargo test --locked、pnpm filter 的原生测试。各语言可实现同一接口，不要求四套 SDK 同时发布。 |
| `schemas/catalog-descriptor.v1.json:6,94–109`、`schemas/registry-item.v1.json:152–166` 支持 backend library/service-template/api-contract，前缀 `be.`。输入 descriptor 的 backend API 留空；最终 registry item 需要 entrypoint/contractRef。 | 每项在 `catalog/items/<id>.json` 声明 owner、language、生态/包名、stability、约束、反例、文档、可执行 example、provenance。抽取来源有 origin、commit、path、rights、changes；`tooling/catalog/src/publish/index.ts:15–21` 对未确认的权利有 strict 门禁。使用原创合成模板时如实区分自身代码与提取来源。 |
| `schemas/backend-export.v1.json:6–24` 要求 id/ecosystem/name/version/entrypoint/contractRef/testCommand。可选 benchmark 必填 commit、hardware、runtime、concurrency、warmup、rawResultsRef。`tooling/catalog/src/adapters/backend.ts:8–16` 只读 JSON、校验语言/生态（允许 git），不读取原生 manifest 的真实版本。 | 由原生构建从 manifest 生成 export，CI 单独验证版本、命令与契约文件，固定 benchmark 证据。Python reference template 可选 language=python/ecosystem=git，entrypoint 指向启动入口。纯协议仍须选 schema 所支持的 language；可暂以参考实现语言登记并在契约说明多语言覆盖，否则需另立语言中立条目 ADR。 |
| `tooling/catalog/src/model.ts:75–104,126–134` 默认定位 `packages/backend/<language-or-ts>/<id 去掉 be.>/ancrel.export.json`，比对 id/name/ecosystem，合并版本与 API，生成 `raw/backend/<slug>.md`。`tooling/catalog/test/model.test.ts:48–58` 显式注入了 `fixtures/backend/be.example-queue` 的目录和描述符。 | fixture 的 descriptor/export 都 unlisted；应保持原样。新条目单独建原生包和有权发布的 descriptor。`contractRef` 可指本条真实生成的 raw 文档或发布的 schema；适配器只验证它是文本。要对每个引用实际做 GET/hash 检查，并补测 `service-template` 公共索引分支。 |
| `tooling/catalog/src/publish/index.ts:24–54,58–95` 将同一模型投影到 registry、分版本的 Markdown、llms.txt/全文与 examples；`project/index.ts:75` 的声明投影仅适合前端 API。 | 模板示例放 `examples/be.<slug>/`，人读指南和 Agent raw 指向同一契约。后端示例展示原生命令、输入输出、故障与恢复；新增类型投影前可用正文/Include 描述。 |
| `tooling/catalog/src/verify/checks.ts:75–80,104–112,191–196` 写死 32 项、要求每项有 docs/frontend 路径和 playground、仅验证前端双向链接。`apps/docs/app/docs/[...slug]/page.tsx:4–5` 排除 item，frontend/[slug] 只枚举 FE。`apps/docs/app/playground/[id]/page.tsx:12–23` 默认读取 TSX 示例。`apps/docs/e2e/docs.spec.ts:71–85` 也冻结数量。 | 人读端增加 backend item 路由和契约页，按 layer/kind 决定可用 playground 或 CLI 示例。在 release 验证中用该版本 descriptor 集合推导数量与路径，保留对历史版本的精确验收、fixture 404，并新增后端 HTML ↔ raw/registry 链接测试。 |
| `.github/workflows/ci.yml:59–86` 已过滤四语言路径，当前 job 仅确认 README 非空。 | 真实包需原生工具安装、锁定依赖测试、生成并上传 export、汇总下载到 model 期望目录，再构建文档与 release；各语言 job 变更独立触发。验证一次 listed 后端条目的版本化/根别名、示例、contractRef、MIME、SHA、权利和双读链接。 |

**互操作应冻结在线路上。** 建议 OpenAPI 定义 HTTP 资源、状态码和条件写；独立 JSON Schema 定义命令、receipt/error、task event、decision、artifact ref、eval result。SSE 规范定义 cursor 生命周期、重复与终态；CLI 规范定义 stdout/stderr、退出码、能力发现和幂等重试。Ancrel 基线 `a7312ca` 未找到已发布的 `ancrel.cli.v1` schema，本报告把它作为 RFC-0002 的对接目标；Rule Studio 的 `schema_version=1` 不构成兼容证明。用同一组 golden vectors 在 Python reference host、独立非 Python 消费者和浏览器 client-core 验证，不共享 Python 模型或 TS 实现依赖。

## 6. RFC-0002 需要拍板的六个分叉

| 分叉 | 证据与取舍 | 建议决定、复议条件 |
|---|---|---|
| 1. 库 SDK 或独立控制面服务 | `tasks.append_event:249` 能参加宿主事务，SDK 部署轻；独立 sidecar/服务可统一鉴权、审计及多语言访问，但引入网络故障与跨服务提交。 | 先定线路契约，再提供 Python SDK 和同进程 HTTP reference host。若第二语言宿主必须共享运行队列、凭据或策略，再以相同契约试独立服务。 |
| 2. CLI/MCP 走 API 或直接访问存储 | `cli.py:176` 的 HTTP-only 模式已有 `tests/test_cli_and_p3b.py:69` 保护；`acp_tools.py:447` 的进程内快捷路径便于桌面离线，却把 DB/外置卷可见性扩展到执行环境。 | CLI 默认走 API。嵌入式 MCP 可以在同信任域调用同一命令处理器，校验 capability、revision、幂等键并生成相同审计事件。跨主机一律走受认证服务。 |
| 3. SQLite-first 或首发 HA 存储 | `db.py:806–845`、`tests/test_tasks_and_scopes.py:420,457` 已给本机竞争/崩溃测试先例；Postgres + 对象存储便于多节点、条件写和恢复，但提高开发及运维门槛。Redis 通知可以降低轮询，单独使用不足以恢复历史。 | 参考实现默认 SQLite + 本地文件，定义 TaskStore/EventLog/ArtifactStore。声明 HA 前另交双节点 worker、数据库故障切换及对象存储对账证据；对同一负载报告 p99 与未恢复副作用。 |
| 4. 统一工具协议或区分执行器/工具端口 | `agent_runtime.py:279,447` 有可替换传输；`acp_tools.py:426` 根据会话暴露工具。强制所有供应商模拟单一协议会丢失问题、恢复、投递不明等能力；只做自由插件又让 UI 难以判断功能可用性。 | 分 `AgentExecutor`（start/attach/interrupt/交付结果）与 `HostToolGateway`（scoped verbs）；能力由握手公布。发布前至少覆盖离线与一种真实传输的协议测试，未知交付禁止盲目重发。 |
| 5. SDK + 可运行蓝图或代码生成模板 | `agent_kinds.py:24,40` 已示范注册式扩展也暴露业务工具依赖。蓝图可追踪 kernel 修订、测试联系紧密；Copier 等脚手架便于个性化，但生成后升级、补丁归属成本较高。 | 首个 `service-template` 用版本化 SDK、原创 Prompt Studio 最小宿主与四组 adapters。第二个 Workflow/Policy 宿主完成同一垂直流程后，再决定哪些文件适合生成和如何升级。 |
| 6. v0.3 先交完整平台或一条闭环 | 只交 runner 无法验证人审与写回；全搬 39,011 行 app Python 会带入领域模型、部署细节和未经验证的 HA 声明。`tests/test_p4_rules.py:154`、`tests/test_preset_drafts.py:24`、`tests/test_local_replay.py:78` 给出可迁移的验收行为。 | Wave 2a 候选首项 `be.task-runtime`：合成证据 → 按基线修改草稿 → 干跑与 Diff → 人工批准 → 条件发布 → 重放收据。注入重复调用、过期批准、竞争保存、断线、worker 重启、外部写后 DB 提交前崩溃。用这个宿主验证 kernel/template；独立 vault、更多引擎、分布式性能承诺延后，达到第 3 项证据门槛后再标 HA。 |

### 测试证据与审计限度

| 需保留的性质 | 可复核的测试入口（均为源码阅读） |
|---|---|
| 幂等、fence、部分失败、事件连续 | `tests/test_tasks_and_scopes.py:348,420,457,523,575,638,742` 覆盖不完整 snapshot、竞争认领、写文件与移指针间崩溃、幂等冲突、取消、SSE 终态及介入。`tests/test_task_deltas.py:35,56` 涵盖并行 run、窗口与回放。 |
| 候选与正式内容隔离 | `tests/test_cleaning_and_stats.py:166,273,946` 检查版本不可变、判断校验与旧批次导入；`tests/test_preset_drafts.py:24,74` 检查外部编辑审计和聊天重启；`tests/test_stat_packages.py:37` 检查只读预览。 |
| 协议与 HITL | `tests/test_cli_and_p3b.py:69,94`、`tests/test_agent_questions.py:50,321`、`tests/test_chat_controls_and_profiles.py:24` 覆盖 CLI 分层、Skill 一致、原生问题与断连处理；`tests/fixtures/{fake_acp,fake_codex,matrix_acp,credential_acp}.py` 模拟供应方进程。 |
| 发布与真实效果 | `tests/test_p4_rules.py:154,255,361` 检查分层评估、续跑、冻结统计及跨层去重；`tests/test_local_replay.py:78,134,589` 验证配对回放、无效引擎与平票；`tests/test_rsi_pipeline.py:259,289,312` 覆盖写回失败、默认只导出、不能唯一定位规则及保留换行。 |
| 凭据与兼容性 | `tests/test_agent_credentials.py:75,123,479`、`tests/test_staging_cleanup.py:11`、`tests/test_tasks_and_scopes.py:861` 分别覆盖密钥轮换/脱敏、清理所有权、旧 DB 升级。没有从这些测试推断跨租户隔离、多主机恢复或吞吐指标。 |

### 审阅过的设计文档

`docs/PHASE1_RSI_CONTRACT.md:7–44` 解释五个环节和目标仓库写保护；`docs/proposals/cleaning-preset-packages.md:15–81` 与 `preset-copilot.md:11–32` 定义包、草稿与工具；`agent-runtimes.md:17–64` 与 `agent-credentials.md:3–12` 规定运行时/凭据；`chat-controls-and-dryrun-profiles.md:14–30` 讨论中断、回退、试跑预算；`codex-integration-proposal.md:84–165` 连接 CLI、任务与产物；`p4-cluster-rules-backtest.md:5–35` 固定聚类来源、三层评估和两步发布。本报告对设计承诺的判断均以当前实现为准。

## 附表 · 后端逐文件体量与入口

计数为源码物理换行数（含注释、空行，即 `wc -l`），排除 .venv、缓存、运行数据库与导出产物。入口列用于定位模块职责，不表示每个文件都能独立抽取。

| 边界 | 文件（相对 `backend/app/`） | LOC | 职责 |
|---|---|---:|---|
| API / 服务 | `__init__.py` | 7 | 包导入安装日志脱敏 |
| API / 服务 | `main.py` | 1227 | API路由、生命周期与任务流 |
| API / 服务 | `models.py` | 298 | HTTP输入模型 |
| API / 服务 | `service.py` | 2060 | 线程、提案、发布与回滚 |
| API / 服务 | `config.py` | 63 | 路径、provider与版本配置 |
| API / 服务 | `error_ux.py` | 875 | 上游/本机失败分类和用户提示 |
| 控制面 | `cli.py` | 2376 | 主命令及HTTP客户端 |
| 控制面 | `rules_cli.py` | 97 | 聊天、回测和发布命令 |
| 控制面 | `cluster_cli.py` | 111 | 聚类命令 |
| 控制面 | `rules_api.py` | 158 | 来源提案、回测与发布预览 |
| 控制面 | `cluster_api.py` | 323 | 聚类编辑、采纳和转线程 |
| 控制面 | `runtime_api.py` | 441 | profile、凭据、模型与路由 |
| 执行/存储 | `db.py` | 1195 | SQLite建表、迁移与事务 |
| 执行/存储 | `tasks.py` | 2205 | 任务、事件、幂等、介入与资产 |
| 执行/存储 | `task_runner.py` | 1145 | 租约、fence、调度恢复 |
| 执行/存储 | `task_deltas.py` | 182 | 文本窗口与事件屏障 |
| 执行/存储 | `staging.py` | 89 | 按数据库归属隔离和回收临时目录 |
| 执行/存储 | `scope_assets.py` | 752 | 基于scope与manifest的资产读取 |
| Agent | `acp_client.py` | 902 | ACP标准输入输出与离线实现 |
| Agent | `acp_router.py` | 1052 | 诊断和流式聊天路由 |
| Agent | `acp_tools.py` | 616 | 会话工具和MCP服务 |
| Agent | `agent.py` | 543 | 业务分析与初始提案 |
| Agent | `agent_executor.py` | 721 | 受租约约束的代理任务 |
| Agent | `agent_kinds.py` | 76 | 任务种类和输出注册 |
| Agent | `agent_profiles.py` | 531 | 用途路由、运行绑定与分支 |
| Agent | `agent_runtime.py` | 642 | 提供方会话适配接口 |
| Agent | `agent_questions.py` | 382 | 规范化问题与时间预算 |
| Agent | `chat_questions.py` | 104 | 聊天问题持久化 |
| Agent | `chat_controls.py` | 242 | 终止与回退 |
| Agent | `codex_chat.py` | 283 | 线程映射、导入和跨进程锁 |
| Agent | `codex_profiles.py` | 60 | 临时profile目录和回收 |
| Agent | `codex_provider.py` | 875 | 原生app-server连接和工作区约束 |
| Agent | `dsh.py` | 89 | DSH命令与权限配置 |
| Agent | `dsh_sync.py` | 470 | 多profile模型配置同步 |
| Agent | `runtime_models.py` | 134 | 模型与推理强度发现 |
| 凭据 | `credentials.py` | 254 | 凭据引用及Keychain存取 |
| 凭据 | `fernet.py` | 62 | macOS加密后备文件格式 |
| 凭据 | `redaction.py` | 97 | 日志、结构化数据和分块脱敏 |
| 证据/清洗 | `reflux.py` | 1241 | 旧模拟/远端数据与导出 |
| 证据/清洗 | `reflux_live.py` | 2644 | 真实拉取、原始快照与资产 |
| 证据/清洗 | `cleaning.py` | 349 | 三态分类和旧批次人工覆写 |
| 证据/清洗 | `cleaning_pipeline.py` | 3322 | 清洗版本、账本、复核与采纳 |
| 证据/清洗 | `cleaning_engine.py` | 512 | 步骤调度和脚本执行 |
| 证据/清洗 | `clean_batches.py` | 60 | 逐批待判与进度 |
| 证据/清洗 | `clean_agent.py` | 262 | 清洗代理工具和结果验证 |
| 证据/清洗 | `seed_data.py` | 1248 | 演示规则、版本和业务种子 |
| 包/试跑 | `preset_packages.py` | 570 | 清洗包有效性、存储与比较 |
| 包/试跑 | `preset_drafts.py` | 861 | 多轮文件草稿与审计 |
| 包/试跑 | `package_agent.py` | 231 | 起草执行器 |
| 包/试跑 | `dry_run_agent.py` | 537 | 冻结、抽样、试跑结果 |
| 包/试跑 | `dry_run_profiles.py` | 197 | 持久化试跑配置和预算 |
| 包/试跑 | `stat_packages.py` | 290 | 统计包规范、版本和默认 |
| 包/试跑 | `stat_scripts.py` | 35 | 独立脚本评估 |
| 包/试跑 | `stats.py` | 1014 | 指标计算与执行器 |
| 包/试跑 | `stats_diff.py` | 504 | 指标差值、归因和对齐 |
| 聚类/发布 | `cluster_agent.py` | 311 | 机理分组代理与checkpoint |
| 聚类/发布 | `cluster_store.py` | 326 | 分组、案例校验及版本 |
| 聚类/发布 | `cluster_export.py` | 113 | 非规则问题导出 |
| 聚类/发布 | `rule_sources.py` | 78 | 解析聚类和清洗证据 |
| 聚类/发布 | `backtest_task.py` | 559 | 分层评估、任务与成绩单 |
| 聚类/发布 | `replay_checks.py` | 391 | 配对回放的稳定性与可信门禁 |
| 聚类/发布 | `local_replay.py` | 284 | 宿主环境准备与回放进程 |
| 聚类/发布 | `local_replay_driver.py` | 456 | 进入目标业务流水线的驱动 |
| 聚类/发布 | `sandbox.py` | 385 | 数据源探测与提案回测模式 |
| 聚类/发布 | `compiler.py` | 192 | 规则编译、Diff与版本包 |
| 聚类/发布 | `release_preview.py` | 148 | 冻结审阅材料并验证 |
| 聚类/发布 | `writeback.py` | 152 | 目标文件映射、比对与替换 |

**测试及夹具**　路径相对 `backend/tests/`。数字为文件 LOC / test 函数定义数，参数化用例不展开。

| 文件 | LOC / test | 文件 | LOC / test |
|---|---:|---|---:|
| `conftest.py` | 12 / 0 | `test_codex_handoff.py` | 165 / 1 |
| `fixtures/credential_acp.py` | 42 / 0 | `test_codex_provider.py` | 419 / 18 |
| `fixtures/fake_acp.py` | 96 / 0 | `test_dsh_sync.py` | 263 / 8 |
| `fixtures/fake_codex.py` | 730 / 0 | `test_error_ux.py` | 620 / 11 |
| `fixtures/matrix_acp.py` | 423 / 0 | `test_local_replay.py` | 635 / 14 |
| `test_acp_and_diagnosis.py` | 226 / 5 | `test_p4_rules.py` | 369 / 4 |
| `test_agent_credentials.py` | 489 / 13 | `test_persistent_chat.py` | 141 / 3 |
| `test_agent_executor.py` | 362 / 14 | `test_preset_drafts.py` | 390 / 8 |
| `test_agent_questions.py` | 354 / 9 | `test_preset_packages.py` | 596 / 12 |
| `test_api.py` | 764 / 8 | `test_rsi_pipeline.py` | 325 / 8 |
| `test_chat_controls_and_profiles.py` | 386 / 8 | `test_runtime_profiles.py` | 600 / 15 |
| `test_clean_agent.py` | 112 / 2 | `test_staging_cleanup.py` | 69 / 1 |
| `test_clean_batching.py` | 277 / 10 | `test_stat_packages.py` | 189 / 6 |
| `test_cleaning_and_stats.py` | 1081 / 7 | `test_stats_diff_and_assets.py` | 766 / 5 |
| `test_cli_and_p3b.py` | 860 / 9 | `test_task_deltas.py` | 143 / 6 |
| `test_cluster.py` | 304 / 4 | `test_tasks_and_scopes.py` | 1013 / 15 |

**构建、资源与设计文件**　以下按源仓库相对路径列出。同名根 Skill 和包内 Skill 分别计数。

| 文件 | LOC |
|---|---:|
| `AGENTS.md` | 30 |
| `backend/.python-version` | 1 |
| `backend/app/cleaning_presets/standard-reflux-cleaning/v2/pipeline.yaml` | 57 |
| `backend/app/cleaning_presets/standard-reflux-cleaning/v2/PRESET.md` | 12 |
| `backend/app/cleaning_presets/standard-reflux-cleaning/v2/prompts/judge.md` | 6 |
| `backend/app/codex-workspace.md` | 5 |
| `backend/app/skills/optimization/references/contracts.md` | 153 |
| `backend/app/skills/optimization/SKILL.md` | 170 |
| `backend/app/stat_presets/by-error-type/v2/PRESET.md` | 8 |
| `backend/app/stat_presets/by-error-type/v2/stats.yaml` | 21 |
| `backend/app/stat_presets/compare/v2/PRESET.md` | 8 |
| `backend/app/stat_presets/compare/v2/stats.yaml` | 20 |
| `backend/app/stat_presets/confusion/v2/PRESET.md` | 8 |
| `backend/app/stat_presets/confusion/v2/stats.yaml` | 32 |
| `backend/app/stat_presets/overview/v2/PRESET.md` | 8 |
| `backend/app/stat_presets/overview/v2/stats.yaml` | 25 |
| `backend/pyproject.toml` | 41 |
| `backend/uv.lock` | 957 |
| `docs/PHASE1_RSI_CONTRACT.md` | 222 |
| `docs/proposals/agent-credentials.md` | 16 |
| `docs/proposals/agent-runtimes.md` | 67 |
| `docs/proposals/chat-controls-and-dryrun-profiles.md` | 61 |
| `docs/proposals/cleaning-preset-packages.md` | 108 |
| `docs/proposals/codex-integration-proposal.md` | 216 |
| `docs/proposals/p4-cluster-rules-backtest.md` | 47 |
| `docs/proposals/preset-copilot.md` | 40 |
| `Makefile` | 34 |
| `README.md` | 59 |
| `skills/rule-studio-optimization/SKILL.md` | 170 |
