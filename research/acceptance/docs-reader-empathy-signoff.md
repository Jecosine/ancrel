# 文档读者共情验收（Reader-Empathy Sign-Off）

- **结论：APPROVED**
- 验收对象：`1a9158383d3f692cfe122e3f141508e3aff6f783`（`Jecosine/w-docs-rsi-rewrite`）
- 验收人设：第一次访问 `https://ancrel.prts.dev` 的外部工程师 / 架构师，对 Ancrel 内部开发史零上下文
- 验收范围：`content/index.mdx`、`content/guides/{rsi-architecture,architecture,cli}.mdx`、`content/backend/{rsi-studio-template,rsi-kernel,task-runtime}.mdx`、`content/start/{prompt-studio,vite-tailwind-v3,next-tailwind-v4}.mdx`，以及 `apps/docs/public/diagrams/rsi/*.svg`
- 前序记录：Round 1 审计 `research/docs-reader-empathy-audit.md`；Round 2 提出 4 项修改；本轮为 Round 3 终验

## 1. Round 2 四项问题逐条复核

| # | Round 2 问题 | 复核结果 | 证据 |
| --- | --- | --- | --- |
| 1 | 图 1 / 图 3 未区分"已支持"与"规划中"，只看图的读者会误以为求解器、记忆系统已发布 | **已解决** | `01-rsi-architecture-overview.svg`：Prompt 为实线绿色卡片 + `已支持` 徽标，策略规则 / 求解器 / 记忆系统为虚线描边 + `规划中` 徽标，右上角新增「当前已支持 / 规划中」图例；`<desc>` 改为"提示词当前已支持，策略规则、求解器和记忆系统仍在规划中"。`03-rsi-extension-boundary.svg`：Prompt Demo 实线 + `已支持`，求解器系统虚线 + `规划中`，`<desc>` 改为"同一组接口计划接入提示词（当前已支持）与求解器（规划中）"。深浅两套预览（`research/diagrams/rsi/previews/`）均已重渲染，徽标与图例在两种主题下可读，无遮挡。 |
| 2 | 图 1 / 图 2 声称"沙箱"，与正文"容器断网与 CPU、内存硬配额仍在规划"矛盾 | **已解决** | `01`：`沙箱与评估 / 分级验证` → `受限评估 / 限时限量验证`；`02`：`沙箱评估 / 隔离试跑` → `受限评估 / 限时限量试跑`，`<desc>` 改为"在受限环境中评估"。全站 SVG 与用户页已无 `沙箱` / `sandbox` 字样，与 `rsi-kernel.mdx:28`、`rsi-studio-template.mdx:34`、`rsi-architecture.mdx:86` 的诚实表述一致。 |
| 3 | 术语残留：`统一命令控制面`、`版本乐观锁`；`rsi-architecture.mdx:92` 写 `L1「安全变更控制面」` 与表格 `L1 · 安全变更` 不一致 | **已解决** | `01`：`统一命令控制面` → `统一命令入口`，`版本乐观锁` → `编辑前版本核对`（与正文"核对编辑前的版本"一致）；`rsi-architecture.mdx:92` 改为 `L1「安全变更」`，与第 97 行表格行一致。 |
| 4 | 首个行动号召是死路：多处要求"准备 Ancrel 源码"，但用户页无任何仓库链接 | **已解决** | `index.mdx:10`、`start/prompt-studio.mdx:8`、`backend/rsi-studio-template.mdx:12` 均改为"先从 [GitHub 获取 Ancrel 源码](https://github.com/Jecosine/ancrel)"。 |

## 2. 五道读者共情闸门

1. **30 秒理解** — 通过。`index.mdx:8` 用一句话说清 Ancrel 做什么（前端组件 + Agent 可查询的同版接口 + 把改动放进草稿、留证据、人工批准后发布），第 10–18 行给出可复制的三步后端试用。`rsi-architecture.mdx:8-10` 以"Agent 补了字段，但旧工单还对吗？审核者怎么知道改了哪一行？崩溃后还要再写一次吗？"开场，读者在第一屏就得到具体心智模型。
2. **图文平衡** — 通过。三张图分别锚定层级（图 1）、生命周期（图 2）、扩展边界（图 3），图后散文承担细节；图上无类名全称，正文无图上不存在的角色。
3. **"今天可用 vs 近期规划"清晰度（Owner 重点项）** — 通过。`rsi-architecture.mdx:70 / 81` 以 ✅ 当前已支持（0.3.0 · 可直接使用）/ 🔜 不远的将来（规划与演进中）分栏；散文中每一处求解器、记忆系统、策略规则的提及都显式标注为规划；图 1 / 图 3 现在在图形层面同样标注，**只看图也不会误判**。`index.mdx:33 / 35` 同步使用"当前支持 / 近期规划"。
4. **一致性** — 通过。目录快照 0.3.0 与前端 npm 包 0.2.0 的关系在 `cli.mdx:8` 与两篇 Tailwind 快速开始中显式说明；三个后端页均有合法 frontmatter；用户页全部为自然中文；`content/start/prompt-studio.mdx` 提供 5 分钟后端上手（`walkthrough.sh` 与 `console/install.sh` 均存在，`packages/backend/python` 下的 `../../../` 相对路径正确）。
5. **零黑话 / 零摩擦** — 通过，见下方闸门结果。

## 3. Round 3 黑话闸门

对 `content/index.mdx content/guides content/start content/backend` 执行：

```sh
grep -rnE "Wave ?[0-9]|Phase ?[0-9]|Stage ?[0-9]|RFC-000[0-9]|ADR-000[0-9]|Item ?#[0-9]+|\bD[1-6]\b|\bF[1-8]\b|\bW2-|be\.[a-z-]+|blob/[0-9a-f]{7,}|[0-9a-f]{40}" \
  content/index.mdx content/guides content/start content/backend
```

命中仅 4 行，全部是**真实文件系统路径**（`examples/be.rsi-kernel/demo.py`、`examples/be.rsi-studio-template/walkthrough.sh`、`examples/be.rsi-studio-template/console`、`examples/be.task-runtime/demo.py`），属于读者需要照抄的命令与包含路径，不是黑话。另检 `沙箱|控制面|乐观锁|sandbox`：零命中。三张 SVG 均通过 XML 解析，`apps/docs/public/diagrams/rsi/` 与 `research/diagrams/rsi/` 副本逐字节一致。

## 4. 遗留观察（不阻塞，供后续参考）

- `01-rsi-architecture-overview.svg:3` 的无障碍 `<title>` 仍写作"（三平面分工与层级）"。"三平面"是内部建模语言，正文已不再使用；仅影响读屏与原始文本抓取，可在下次顺手改为"（双入口、核心引擎与可插拔目标）"。
- `rsi-architecture.mdx` 保留了 L0–L5 自创刻度，但已明确标注为"Ancrel 用来衡量自身进展的尺度"并用自然语言逐级描述，读者不会误认为行业标准。
- `rsi-architecture.mdx:44` 用 `PREVIEW` 作为占位符，已在同句说明"PREVIEW 代表这次的预览编号"，可接受。

## 5. 结论

Round 2 的四项问题全部干净解决，未引入回归。作为零上下文外部读者，我可以在这套文档上完成"看懂 → 5 分钟跑通 → 判断今天能用什么、什么还在规划 → 知道从哪里取源码"的完整路径。**准予发布。**
