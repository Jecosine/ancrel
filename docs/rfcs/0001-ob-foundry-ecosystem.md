# RFC-0001 · ob-foundry 产品与系统架构

| 字段 | 值 |
|---|---|
| 状态 | **Proposed**，等待 §8 Owner Decision Gate 签字后转 Accepted |
| 作者 | Lead Systems & Product Architect (`claude`)；协调：OB |
| 日期 | 2026-12-01 |
| 取代 / 被取代 | 无。本 RFC 是 `ob-foundry` 的第一份架构权威；与 Phase-1 报告冲突时以本文为准 |
| 执行计划 | [`docs/plans/wave1-frontend-execution-plan.md`](../plans/wave1-frontend-execution-plan.md) |
| 输入证据 | `research/rule-studio-frontend-audit.md`（本仓提交 `ac973f79ed707798810b8b6a62e72c56b5e7e0d9`，简称 **[A]**）；`research/zeron-style-and-docs-ecosystem.md`（本仓提交 `2de6a7ac895fe912a169fa45c54eeedb80de4d94`，简称 **[Z]**） |
| 源仓锚点 | `rule-studio` @ **`4cc384c3bdbd09a3a50268adf81ba23f53aac93e`**（只读）；Zeron 原生应用 @ `7ac34e0b3558c1691b3ed399c539ccf58797ccf0`（仅作设计参照，不抽取代码） |

**一句话结论。** `ob-foundry` 是一个"包 + 目录 + 文档 + 契约"同版发布的基础设施产品：前端组件以 **Tailwind 无关的预编译 CSS + `--ob-*` 作用域变量** 交付，同时兼容 Vite/Tailwind v3 与 Next/Tailwind v4 消费方；文档站用 **Fumadocs Core + Next.js 静态导出**，人读 HTML 与代理读的 `llms.txt` / `raw/*.md` / `registry.json` / DTCG `tokens.json` 由同一个 release model 生成并在 CI 中互相校验。v0.1（Wave 1a）只交付一条可验证的纵切：tokens → P0 控件 → `ResizableSplit`/`WorkspaceShell`/`ActivityRail`/`ime` → 双读文档站 → 下游消费仓与代理发现冒烟测试。

---

## 1. 产品定位、核心不变量与边界

### 1.1 为什么是"产品生态"而不是工具文件夹

复制粘贴目录的失败模式在 `rule-studio` 里已经可见：同一暗色画布在 TSX 中以 `#0c0c0e`/`#111114`/`#141417`/`#111113` 四种字面量漂移（[A] §3，共 104 处），`text-[11px]`/`text-[10px]` 合计 756 处，两套 HTTP/SSE 客户端各自演化出不兼容的错误模型（[A] §5 "容易丢失的行为" 2–3）。抄一份代码不会让这些事实收敛；只有**版本化发布 + 机器可校验的契约 + 下游可复验的采用路径**才能。因此 `ob-foundry` 的交付物以 release 为单位，每个 release 同时包含：

1. 可安装的包（npm 首发，Wave 2 起 Go/PyPI/Cargo）；
2. 同版本的目录条目（`registry.json` + `registry/<id>.json`，带 SHA-256）；
3. 同版本的人读文档与机器读 Markdown（同一 AST 投影）；
4. 同版本的 token 交换文件（W3C DTCG 2025.10）；
5. 同版本的代理技能入口（`skills/ob-foundry/SKILL.md`）；
6. 一组从**打包产物**（`pnpm pack` tarball）安装并通过测试的消费 fixture。

任何一项缺失或彼此不一致，release 不得发布（§5.3）。

### 1.2 核心不变量（Hard Invariants）

| # | 不变量 | 可执行的含义 | 执行点 |
|---|---|---|---|
| I1 | **Read-Only Source Provenance** | 源仓只读：抽取只能通过 `git -C <src> show <SHA>:<path>` 读取固定提交，永不 checkout、写入、提交、安装依赖或运行源仓脚本。每个抽取条目在 `catalog/items/<id>.json` 记录 40 位 `commit`、`path`、`rights`、`changes`。构建产物中不得出现源仓绝对路径或 `rule_studio_*` 存储键 | `schemas/registry-item.v1.json` 的 provenance 条件约束；`tooling/lint` 的 `ob/no-source-leak` 扫描 `dist/**` 与 `.release/**` |
| I2 | **Strict FE/BE Separation** | `packages/frontend/**` 与 `packages/backend/**` 之间零 import、零构建依赖；后端各语言使用原生 manifest 与工具链；两者只在 `catalog/` 描述层与 release 汇合 | `dependency-cruiser` 规则 `no-fe-be-cross`；CI 路径矩阵 |
| I3 | **SSOT for Human + Agent** | 每条事实只有一个权威输入（§6.1 表）；HTML、`raw/*.md`、`registry/*.json`、`llms*.txt` 全部是同一 release model 的投影。任何手写的第二份 props 表、token 表、示例代码都视为缺陷 | registry 编译器交叉校验 + "注入漂移必失败" 负例（计划 §M4） |
| I4 | **Zero Domain Leakage** | 公开 API 只描述展示模型、用户意图和布局；不出现 preset、reflux、cleaning、scope、proposal、task-run、profile、credential 等 `rule-studio` 领域名词；不出现中文硬编码业务文案（可见文案由 props/`labels` 注入，默认英文中性） | `ob/no-domain-terms` 词表 lint；代码评审清单 |
| I5 | **Dogfooding First** | 文档站自身的外壳、分栏、导航、状态标签、按钮必须通过**已发布的 `exports`** 使用 `@ob-foundry/*`；playground 能跑而站点自身用不了的 API 视为不合格 | `apps/docs` 禁止 deep import（`ob/no-deep-import`）；M3 验收 |

另有两条工程不变量：**I6 Tailwind 无关的组件样式**（§2.4）与 **I7 不可变快照**（`/v/<release>/` 一经发布永不覆写，§5.3）。

### 1.3 v0.1 明确不做（Non-Goals）

- 不迁移、不修改 `rule-studio`；兼容性用**复刻其工具链基线的合成消费 fixture** 证明（React 18.3.1 + Vite 6.4 + Tailwind 3.4.19，见 [A] §2）。
- 不发布任何后端包；`packages/backend/**` 只建立目录契约、manifest 约定与一个**不进入可用目录**的 backend 测试条目（验证 registry 后端分支）。
- 不做 `@ob-foundry/client-core`、`ChatComposer`、`SimpleMarkdown`、`UnifiedDiffBlock`、Overlay 系（Dialog/Drawer/Popover/Toast/Tooltip）、`FilterBar`、分页表——全部列入 Wave 1b（计划 §7）。
- 不做命令面板、通用快捷键注册表、虚拟列表、ErrorBoundary（[A] §4 判定为"0 可直接移植 LOC 的缺口"，须先有消费用例）。
- 不做多语言 UI 文案系统；组件只接受 `labels` 注入。不做文档站 i18n 路由（内容以中文为主、标识符英文）。
- 不做运行时 Markdown 内容协商、服务端搜索或任何需要 Node 运行时的端点；站点是纯静态产物。
- 不做 CJS 产物；包为 ESM-only（Tailwind v3 preset 例外，见 §2.5）。
- 不做 Figma 同步、视觉回归 SaaS、性能基准平台。

---

## 2. 统一设计语言与 Token 治理

### 2.1 跨报告张力裁决表

| # | 张力 | [A] 立场 | [Z] 立场 | **裁决** |
|---|---|---|---|---|
| T1 | 色值来源 | zinc 体系：画布 `#fafafa/#0c0c0e`，rail `#f4f4f5/#111114`，侧栏 `#141417` | 近黑分层 `#0c0c10/#16161a/#212127/#292930`，已算 WCAG | **`sys.*` 取 [Z] §2.1 提案值**（已有对比计算），按 [A] 的五个界面角色补齐 `chrome`；`rule-studio` 字面量只出现在迁移 recipe 的映射表里 |
| T2 | 表面角色数 | canvas / chrome / sidebar / panel / overlay | canvas / panel / raised / overlay | **`sys.surface.{canvas,chrome,panel,raised,overlay,sunken}` 六个**：sidebar 与 rail 同属 `chrome`（亮度相同，[A] 原文"相同亮度可指向同一原色"）；`sunken` 承载代码块、日志面（Zeron Surface recipe 的 sunken） |
| T3 | CSS 变量命名 | `--ob-surface-canvas`（拟议） | `--ob-<path-with-hyphens>`，如 `--ob-sys-surface-panel` | **全路径双射**：`sys.surface.panel` ⇔ `--ob-sys-surface-panel`，`comp.button.bg` ⇔ `--ob-comp-button-bg`。可机械反解，lint 白名单可直接生成 |
| T4 | 默认主题 | `rule-studio` 默认亮色，`.dark` class 切换，无持久化 | 站点声明 dark | **tokens 默认暗色**（与 `/tokens.json` 默认上下文一致）；提供 `.dark` 兼容桥，桥接模式下"无 `.dark` = 亮色"，使 class 策略应用零改动接入（§2.5） |
| T5 | 字号底线 | 实测 9/10/11px 大量存在 | 12px 起，正文 16 | **双尺度**：阅读面 `sys.type.body` 16px/1.6；工作台 `sys.type.ui` compact 12px / comfortable 13px，`sys.type.meta` 11px 为全系统下限。9px、10px 禁止（lint 无对应 token 即失败） |
| T6 | 间距梯度 | 实际 4/6/8（`gap-1.5`/`gap-2`） | 2/4/8/12/16/24/32/48/64 | **合并为 `ref.space.{px2,px4,px6,px8,px12,px16,px24,px32,px48,px64}`**，以 rem 输出；6px 保留给工作台紧凑间隙 |
| T7 | 动效 | 150ms 默认、分栏 100ms、进度 300ms，无 reduced-motion | `fast/normal` 120/180ms | **`sys.motion.{fast,normal,slow}` = 120/180/300ms**；`@media (prefers-reduced-motion: reduce)` 下全部变 `0ms`，加载态必须有文字 |
| T8 | 层序 | `z-50/z-[60]/z-[70]` 嵌套递增 | `base/sticky/popover/modal` 0/10/20/30 | **采用 [Z] 四档**；嵌套浮层靠 portal 挂载顺序而非 z 值递增（Wave 1b Overlay 落实） |
| T9 | Tailwind 交付方式 | "预编译作用域 CSS，或 Tailwind preset + content 扫描" | CSS 包 + Tailwind v4 `@theme inline` adapter | **组件只发预编译 CSS，永不要求消费方扫描 `node_modules`**；Tailwind adapter（v4 CSS / v3 preset）只服务消费方**自己的**工具类（§2.5） |
| T10 | 字体 | 系统栈 + `PingFang SC` + `Inter` + `JetBrains Mono`，依赖本机 | Geist + Geist Mono 可变字重 | **Geist 优先 + CJK 与既有 fallback 保留**（§2.3）；tokens 只声明 family，不打包字体文件；文档站自托管 Geist |

### 2.2 Token 三层架构（W3C DTCG 2025.10）

- **`ref.*`（原始值，design-system owner 独占）**：色阶、尺寸、时长、字族。**不输出为 CSS 变量**——这使"`ref` 泄漏"在结构上不可能，Stylelint 只需拒绝 `--ob-ref-*`。
- **`sys.*`（语义角色，按 `theme × density` 解析）**：组件与消费方唯一允许引用的层。
- **`comp.*`（组件公开覆盖槽）**：仅当某组件需要对外暴露可调槽位时才建，默认 alias 到 `sys.*`；v0.1 只允许 `comp.split.handle.*`、`comp.rail.width` 两组（工作台结构尺寸）。

文件布局（`packages/frontend/tokens/src/`）：

```text
src/
├── ref.tokens.json                 # 全部原始值，DTCG 2025.10，color 用 {colorSpace,components,alpha}
├── sys.tokens.json                 # 语义角色，$value 只能是 {ref.*} 别名
├── comp.tokens.json                # 组件槽，$value 只能是 {sys.*} 别名
├── contexts/theme.light.json       # 只覆盖 theme 轴上的 sys 键
├── contexts/theme.dark.json
├── contexts/density.compact.json   # 只覆盖 density 轴上的 sys 键
├── contexts/density.comfortable.json
└── contrast-pairs.json             # 允许的 fg/bg 组合与阈值（4.5 / 3.0）
```

**解析规则**（`[Z]` §2.2 的 resolver 语义，落地为硬约束）：base ← 每轴恰好一个 context；同一键被两条轴覆盖 → 构建失败；四个组合（dark/light × compact/comfortable）都必须完全解析、类型一致、别名无环；`$type` 必须显式出现在每个叶子。

**v0.1 `sys.*` 角色清单**（值为提案，以 M1 对比门禁为最终裁判）：

| 族 | 键 | 暗 / 亮 |
|---|---|---|
| `sys.surface` | `canvas` `chrome` `panel` `raised` `overlay` `sunken` | 暗 `#0c0c10 #111115 #16161a #212127 #292930 #0a0a0d`；亮 `#f5f5f7 #f0f0f3 #ffffff #fafafd #ffffff #f2f2f5` |
| `sys.ink` | `primary` `secondary` `muted` `disabled` `inverse` | 暗 `#ededef #c0c0c9 #a5a5b0 #6b6b75 #0c0c10`；亮 `#202025 #393941 #52525e #9a9aa5 #ffffff` |
| `sys.border` | `subtle` `default` `control` | 暗 `#292930 #373740 #858591`；亮 `#e6e6ea #d2d2da #737380` |
| `sys.action` | `accent` `accentInk` `hover` `pressed` `selected` `focus` | accent 暗 `#b9a3d2` / 亮 `#684a84`（Zeron 克制紫）；hover/pressed/selected 为不透明合成色，focus 为 2px 环 + 2px offset |
| `sys.status.<tone>` | `tone ∈ {success,warning,danger,info}` × `{fg,bg,border}` | fg 暗 `#34d399 #edc678 #f39b9b #a1c4ef`；亮 `#176649 #765400 #9f3035 #315c91`；bg/border 为经对比验证的低饱和配对 |
| `sys.diff` | `add.{fg,bg}` `remove.{fg,bg}` `gutter` | 与 status.success/danger 同色相，独立键（[A] §3："diff.add/remove 单列"） |
| `sys.type` | `body` `ui` `meta` `code` `heading.{1,2,3}` × `{size,lineHeight,weight}`；`family.{sans,mono}`；`numeric` | body 16/1.6；ui 12↔13（density 轴）；meta 11；code 12↔13；`numeric = "tabular-nums"` |
| `sys.space` | `hair` `tight` `snug` `inset` `gap` `section` | compact `2 4 6 8 8 24`；comfortable `2 4 8 12 12 32`（px，输出 rem） |
| `sys.size` | `control` `row` `icon` `hitTarget` `titleBar` | compact `28 32 16 32 36`；comfortable `32 40 16 40 40`；`hitTarget` 在 `(pointer: coarse)` 下取 44 |
| `sys.radius` | `sm` `md` `lg` `xl` `pill` | 4 / 6 / 8 / 12 / 9999 |
| `sys.elevation` | `raised` `overlay` | 只有两档阴影；`forced-colors: active` 下替换为 1px `CanvasText` 边 |
| `sys.motion` | `fast` `normal` `slow` `easing` | 120 / 180 / 300ms，`cubic-bezier(.2,0,0,1)` |
| `sys.layer` | `base` `sticky` `popover` `modal` | 0 / 10 / 20 / 30 |

**WCAG 门禁**：`contrast-pairs.json` 列出每一对允许的前景/背景（含 hover/selected/overlay 合成后的实际背景），对四个上下文逐对计算 sRGB 相对亮度对比；普通文字 ≥ 4.5:1、≥18.66px 粗体/24px 常规的大字 ≥ 3:1、控件边界与状态图形（`sys.border.control`、`sys.action.focus`、status 图标）≥ 3:1。`sys.border.subtle` 明确标注为装饰性，**不得**作为控件唯一可识别边界。半透明值一律先合成为不透明色再入表——这也是为什么 v0.1 的 `sys.*` 色值全部不透明。

### 2.3 字体与数字

```text
sys.type.family.sans = "Geist", "Inter", -apple-system, BlinkMacSystemFont,
                       "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif
sys.type.family.mono = "Geist Mono", "JetBrains Mono", "SF Mono", Menlo, Monaco, Consolas, monospace
```

- Geist 对拉丁与数字，CJK 字符自然落到 `PingFang SC`/`Hiragino Sans GB`/`Microsoft YaHei`；`Inter` 位居第二，保证未装 Geist 的 `rule-studio` 式消费方观感不突变。
- **取舍**：tokens 不打包字体文件，避免把 ~100KB 字体强加给所有消费方；代价是"未安装 Geist 时字形不同"。文档站以 `next/font/local` 自托管 Geist（OFL），可选的 `@ob-foundry/tokens/fonts.css` 留到 v0.2 再评估。
- 时间、百分比、计数、序号、表格数值列统一 `font-variant-numeric: var(--ob-sys-type-numeric)`；`rule-studio` 里 `tabular-nums` 为 0 次（[A] §3），这是 v0.1 的显式修正。

### 2.4 组件样式策略（I6：Tailwind 无关）

`@ob-foundry/ui` 与 `@ob-foundry/workspace` 的样式以**普通 CSS** 编写，只引用 `var(--ob-sys-*)`/`var(--ob-comp-*)`，用 Lightning CSS 打包为两份等价产物：

| 产物 | 结构 | 适用 |
|---|---|---|
| `styles.css` | 全部规则包在 `@layer ob.reset, ob.components;` 中 | Tailwind v4 / 现代应用：在入口声明 `@layer theme, base, ob, components, utilities;`，ob 位于 preflight 之后、工具类之前 |
| `styles.unlayered.css` | 同一规则，无 layer；每条规则以 `.ob-*` 类为锚，特异性 ≥ `(0,1,0)` | Tailwind v3 / 遗留应用（v3 的 preflight 与 utilities 都不在原生 layer 中，分层规则会输给任何未分层规则；未分层 + 类锚才能战胜 `button{background-color:transparent}` 这类元素级 preflight） |

样式契约（lint 强制）：

1. **类名命名空间**：`.ob-<Component>`，变体用 data 属性：`.ob-Button[data-variant="primary"][data-size="sm"]`。禁止通配与元素选择器（`*`、`button`、`html`、`body`）出现在包 CSS 中——组件只样式化自己的根与后代。
2. **自带最小 reset**：组件根上显式设置 `box-sizing`、`font: inherit`、`appearance`、`margin:0`，不依赖消费方是否有 preflight。
3. **公开定制面 = props + `comp.*` 变量 + 仅限布局的 `className`**。组件根永不设置 `margin`、`position`（除 sticky 等语义需要）、`grid-area`、`flex` 子项属性，因此消费方用 Tailwind（v3/v4 皆可）写 `className="mt-2 col-span-2"` 不会与 ob 规则冲突，与 CSS 引入顺序无关。用工具类覆盖颜色/间距**不受支持**，文档与 lint 明示。
4. 运行时动态值（拖动宽度）只能写受控私有变量 `--ob-private-split-left` 等，单位与范围由组件限定。

**取舍**：放弃"组件用 Tailwind 写"的开发便利，换来零 `content` 扫描、零 Tailwind 版本耦合、对 v3/v4/无 Tailwind 消费方行为一致。

### 2.5 主题与密度作用域契约（核心兼容性合同）

`@ob-foundry/tokens` 生成的 CSS **只声明自定义属性，不样式化任何元素**。所有选择器包在 `:where()` 中（特异性 0），消费方覆盖永远获胜：

```css
/* @ob-foundry/tokens/css  —— 生成物节选 */
:where(:root), :where([data-theme="dark"])   { color-scheme: dark;  --ob-sys-surface-panel: #16161a; /* …全部 theme 轴 sys 键… */ }
:where([data-theme="light"])                 { color-scheme: light; --ob-sys-surface-panel: #ffffff; }
:where(:root), :where([data-density="comfortable"]) { --ob-sys-space-inset: 0.75rem; --ob-sys-size-row: 2.5rem; }
:where([data-density="compact"])             { --ob-sys-space-inset: 0.5rem;  --ob-sys-size-row: 2rem; }
@media (prefers-reduced-motion: reduce) { :where(:root) { --ob-sys-motion-fast: 0ms; --ob-sys-motion-normal: 0ms; --ob-sys-motion-slow: 0ms; } }
```

- **作用域规则**：`data-theme` / `data-density` 可出现在任意元素上，并在该子树内**重声明该轴全部 `sys.*` 变量**（不依赖别名链继承），因此嵌套的双主题预览、局部暗色 inspector 均正确，且不改变整份文档（[A] §3 "局部暗色预览不应改变整份文档"）。
- **默认值**：无属性时 = `dark` + `comfortable`。
- **`.dark` 兼容桥**（`@ob-foundry/tokens/css/compat-dark-class.css`，opt-in）：

```css
:where(html:not([data-theme]))      { /* light 全量 */ }
:where(html.dark:not([data-theme])) { /* dark 全量 */ }
```

  桥接模式下"根无 `.dark` = 亮色、有 `.dark` = 暗色"，与 Tailwind v3 `darkMode: 'class'` 语义一致；只要出现 `data-theme`，桥自动让位。`rule-studio` 式应用（`App.tsx:58,226–231` 切换 `documentElement.dark`）只需引入两个 CSS 文件即可跟随其现有开关。
- **Tailwind v4 adapter**（`@ob-foundry/tokens/tailwind-v4.css`）：`@theme inline { --color-ob-panel: var(--ob-sys-surface-panel); --spacing-ob-inset: var(--ob-sys-space-inset); … }`。工具类统一带 `ob-` 前缀（`bg-ob-panel`、`p-ob-inset`），**不覆盖消费方已有的 `--color-*` 命名**；`@theme inline` 保证工具类在使用处读取变量，因而跟随作用域。
- **Tailwind v3 adapter**（`@ob-foundry/tokens/tailwind-v3`，ESM + CJS 双格式 preset）：`theme.extend.colors.ob = { panel: 'var(--ob-sys-surface-panel)', … }`，同样 `ob-` 前缀。已知限制：v3 下 `bg-ob-panel/50` 透明度修饰符不可用（变量非通道格式），文档明示；v4 通过 `color-mix` 可用。
- **运行时主题切换、跟随系统、持久化**不进 tokens 包：`@ob-foundry/workspace` 的 `WorkspaceShell` 接受受控 `theme`/`density` props 并只写自身根元素；全局策略由消费应用决定（[A] §3）。

### 2.6 Design Lint（把规则放在会失败的地方）

| 工具 | 规则 ID | 拒绝 | 允许 |
|---|---|---|---|
| Stylelint 插件 `@ob-foundry/stylelint-plugin`（`tooling/lint/stylelint/`） | `ob/no-raw-color` | 任何 hex/rgb/hsl/oklch/命名色字面量（含嵌套于 `border`、`box-shadow`、`background`） | `inherit` `currentColor` `transparent` 及系统色（仅 `forced-colors` 块内） |
| | `ob/no-raw-dimension` | padding/margin/gap/radius/font-size/line-height/duration 中未批准的长度 | `0`、`100%`、`var(--ob-sys-*)`、`calc()` 内仅含 token 与无单位系数 |
| | `ob/known-token` | 不在 `@ob-foundry/tokens/allowlist.json` 中的 `--ob-*` 引用；任何 `--ob-ref-*` | 生成白名单 + `--ob-private-*`（仅在声明它的组件文件中） |
| | `ob/no-global-selectors` | 包 CSS 中的 `*`、元素、`:root`、`html`、`body` 选择器 | tokens 生成物（生成目录豁免） |
| ESLint 插件 `@ob-foundry/eslint-plugin`（`tooling/lint/eslint/`） | `ob/no-arbitrary-value` | `className`/`clsx`/`cva` 静态分支中的 `bg-[#…]`、`p-[7px]`、`text-[10px]` 等任意值 | 布局类（flex/grid/gap 等）由消费方配置决定 |
| | `ob/no-literal-style` | `style={{ gap: 7, color: '#444' }}` 等字面量 | `style={{ '--ob-private-split-left': px }}` 形式的受控私有变量 |
| | `ob/no-domain-terms` | 公开类型/标识符中的领域词表（I4） | — |
| | `ob/no-deep-import` | `@ob-foundry/*/src/**`、`dist/**` 深导入 | `package.json#exports` 声明的子路径 |
| dependency-cruiser（`tooling/lint/depcruise.cjs`） | `no-fe-be-cross` `no-ui-client-core` `no-docs-reverse` `no-circular` `no-source-repo-path` | 见 §3.3 | — |

例外机制：行内 `/* ob-lint-allow <rule> -- reason: … owner: … expires: <version> */`，CI 汇总清单；过期即失败。

---

## 3. Monorepo 拓扑、包 DAG 与 FE/BE 多语言架构

### 3.1 目录布局（定稿）

```text
ob-foundry/
├── apps/
│   └── docs/                         # Next.js(App Router) + Fumadocs Core + fumadocs-mdx，output:'export'
├── packages/
│   ├── frontend/
│   │   ├── tokens/                   # @ob-foundry/tokens       DTCG 源 → CSS/JSON/TS/Tailwind adapters
│   │   ├── ui/                       # @ob-foundry/ui           React 原子控件 + 预编译 CSS
│   │   ├── workspace/                # @ob-foundry/workspace    工作台布局与交互原语，子路径导出
│   │   └── client-core/              # @ob-foundry/client-core  Wave 1b：纯 TS HTTP + 增量 SSE（v0.1 仅占位 README）
│   └── backend/                      # Wave 2+，v0.1 只有契约与 README
│       ├── go/                       # go.mod（单 module，多 package）
│       ├── python/                   # pyproject.toml + uv workspace
│       ├── ts/                       # 每个包独立 package.json；进入 pnpm glob 前须 ADR
│       └── rust/                     # Cargo.toml workspace
├── catalog/
│   └── items/<id>.json               # 人写描述：owner、constraints、antiPatterns、provenance、docs、examples
├── schemas/                          # JSON Schema 2020-12：registry-index/item、catalog-descriptor、dtcg-profile
├── content/                          # MDX：guides/ adr/ recipes/ rfc/ components/<slug>.mdx
├── examples/
│   ├── <id>/                         # 每条目最小可运行示例（入口文件即文档代码块来源）
│   └── consumers/                    # 消费 fixture：vite-tw3-react18/、next-tw4-react19/、agent-smoke/
├── skills/ob-foundry/SKILL.md        # 代理发现入口（随 release 发布）
├── tooling/
│   ├── catalog/                      # registry 编译器、MDX→Markdown 投影、llms 生成、release 组装与校验
│   ├── lint/                         # stylelint/eslint 插件、depcruise 配置、负例 fixtures
│   └── cli/                          # @ob-foundry/cli（v0.1.1，见 D4）
├── docs/{rfcs,plans}/                # 本 RFC 与执行计划（工程治理文档，不进入站点 content/）
├── research/                         # Phase-1 证据，只读归档
├── pnpm-workspace.yaml               # apps/*, packages/frontend/*, tooling/*, examples/**（含 package.json 者）
├── turbo.json
└── .changeset/                       # 前端包 fixed 版本组
```

`docs/` 与 `content/` 刻意分离：`docs/` 是仓库治理（RFC、计划），`content/` 是对外产品文档；ADR 正文在 `content/adr/`，可从 RFC 链接。

### 3.2 前端包定义

| 包 | 公开入口（`exports`） | 运行时依赖 | peer | 产物 |
|---|---|---|---|---|
| `@ob-foundry/tokens` | `.`（TS：`Theme`、`Density`、`SysTokenPath` 联合类型、`cssVar()`、`tokenIndex`）· `./css` · `./css/compat-dark-class.css` · `./tailwind-v4.css` · `./tailwind-v3` · `./dtcg/*.json` · `./allowlist.json` | 无 | 无 | ESM + `.d.ts` + CSS + JSON；`sideEffects: ["*.css"]` |
| `@ob-foundry/ui` | `.` · `./styles.css` · `./styles.unlayered.css` | 无（不依赖图标库；图标经 slot 注入，`StatusBadge` 内置 5 个最小 SVG 字形） | `react`/`react-dom` `^18.3.0 \|\| ^19.0.0`；`@ob-foundry/tokens` `~0.1.0` | ESM + `.d.ts` + CSS |
| `@ob-foundry/workspace` | `.`（`WorkspaceShell`、`ActivityRail`、`ResizableSplit`、`ResizeHandle`、storage adapters）· `./keyboard`（IME/平台修饰键，DOM 核心 + React 薄适配）· `./styles.css` · `./styles.unlayered.css`；Wave 1b 增 `./markdown`、`./diff`、`./transcript` | `@ob-foundry/ui` `workspace:*`→发布时精确版本 | 同 ui | 同上 |
| `@ob-foundry/client-core`（1b） | `.`（`createHttpClient`、`HttpError`、`decodeSseStream`、`subscribe`） | 无 | 无（**禁止** React） | ESM + `.d.ts`，可在 Node 22+/浏览器/Worker 运行 |

- `tokens` 作为 **peer** 而非 dependency：保证全应用只有一份 token CSS，版本冲突在安装期暴露。
- React peer 覆盖 18.3 与 19：`rule-studio` 锁定 React 18.3.1（[A] §2），文档站用 React 19；CI 两套消费 fixture 同时验证。组件不使用 React 19 独占 API（`use`、ref-as-prop），统一 `forwardRef`。
- ESM-only；`tsup` 构建 JS，`tsc --emitDeclarationOnly` 出声明，`publint` + `@arethetypeswrong/cli` 检查 exports。

### 3.3 依赖 DAG 与护栏

```text
                ┌──────────────┐
                │   tokens     │◀──────────────┐
                └──────▲───────┘               │
                       │ peer                  │ (CSS/JSON 产物)
                ┌──────┴───────┐               │
                │      ui      │               │
                └──────▲───────┘               │
                       │ dep                   │
                ┌──────┴───────┐        ┌──────┴────────┐      ┌───────────────┐
                │  workspace   │        │ tooling/catalog│◀────│ catalog/ schemas/
                └──────▲───────┘        │ (读 dist/*.d.ts │      │ content/ examples/
                       │                │  与包 manifest) │      │ skills/
                       │                └──────┬─────────┘      └───────────────┘
                ┌──────┴────────────────────────▼──────┐
                │ apps/docs（只经 exports 导入包；只读 .release/ 产物）│
                └──────────────────────────────────────┘
   client-core（孤立节点，Wave 1b）   packages/backend/**（孤立子图，只向 catalog 导出 JSON）
```

| 规则 | 禁止 | 理由 |
|---|---|---|
| `no-circular` | 任何包间或包内环 | 构建可拓扑排序 |
| `no-docs-reverse` | `packages/**`、`tooling/**` import `apps/docs/**` 或 `examples/**` | 文档是投影，不是依赖 |
| `no-ui-client-core` | `ui`、`workspace` import `client-core`（反之亦然） | UI 只接收展示模型；传输↔视图投影属于消费应用适配器（[A] §5） |
| `no-fe-be-cross` | `packages/frontend/**` ↔ `packages/backend/**` | I2 |
| `no-tokens-runtime` | `tokens` 依赖任何运行时包、DOM 副作用 | 纯数据 |
| `no-source-repo-path` | 源码或产物中出现 `/Users/`、`rule-studio`、`jws/`、`rule_studio_` | I1 |
| `no-deep-import` | 绕过 `exports` 的路径 | 公开 API 即 registry 中 `api.importPath` |

### 3.4 后端预留：边界契约（Wave 2 零返工）

v0.1 只落地"如何加入"，不落地任何后端代码：

1. **原生自治**：每种语言根目录一个原生 workspace —— `packages/backend/go/go.mod`（module path 待 D1 定组织 Git 主机后确定）、`packages/backend/python/pyproject.toml`（`[tool.uv.workspace]`）、`packages/backend/rust/Cargo.toml`（`[workspace]`）、`packages/backend/ts/<pkg>/package.json`（需 ADR 后才加入 pnpm glob，且不得依赖前端包）。测试命令各用原生：`go test -race ./...`、`uv run pytest`、`cargo test --locked`、`pnpm --filter`。
2. **导出契约**：每个后端包提供 `foundry.export.json`（由原生脚本生成，schema `schemas/backend-export.v1.json`），字段 `{ id, ecosystem, name, version, entrypoint, contractRef, testCommand, benchmarks?: [{ commit, hardware, runtime, concurrency, warmup, rawResultsRef }] }`。`tooling/catalog/src/adapters/{go,python,rust,ts}.ts` 只读这份 JSON 与 manifest，永不 import 后端代码。
3. **目录统一**：后端条目使用同一 `registry-item.v1` 的 backend 分支（`id: be.*`，`api.entrypoint` + `api.contractRef`），与前端共享检索、版本选择、`llms.txt` 与 raw。
4. **RFC 集成**：后端设计先以 `content/rfc/` 中 `status: proposed` 文档出现，落地后在 frontmatter 链接 `itemId` 与首个 release。性能声明必须链接可复核测量（[Z] §3.5）。
5. **CI**：GitHub Actions 路径矩阵——`packages/backend/go/**` 变更只触发 Go job；registry 汇总 job 仅消费各语言 job 上传的 `foundry.export.json` artifact。
6. **v0.1 验证**：`tooling/catalog/fixtures/backend/be.example-queue/` 提供一个**仅测试用**的后端导出，证明 backend 分支的 schema、索引与 raw 投影可用，但 `stability: experimental` 且标记 `unlisted: true`，不进入发布索引。

### 3.5 Registry schema v1：对 [Z] §3.3 的三处修订

[Z] 的 v1 草案中 `kind: library` 只能出现在 `be.*` 分支，但 v0.1 需要发布 `fe.ime`（键盘工具库）与 `fe.tokens`（设计 token 包）。定稿修订：

1. `kind` 枚举增加 `design-tokens`；`oneOf` 改为三支：**(a)** `react-component`（`fe.*`，要求 `importPath/symbol/typeRef/props` 与 `tokenDependencies`）；**(b)** `library | design-tokens` 且 `layer: frontend`（`fe.*`，`language: typescript`，要求 `importPath/symbols[]/typeRef`）；**(c)** `library | service-template | api-contract` 且 `layer: backend`（`be.*`，要求 `entrypoint/contractRef`）。
2. `provenance` 增加可选 `references[]`（`{ repo, commit, path, note }`），用于"按源仓模式**重新实现**"的条目：这类条目 `mode: original`，诚实区分于逐行血统的 `mode: extracted`。`rights` 字段取值格式 `org-internal; approved-by=<owner>; ref=<PR/ticket>`。
3. 索引条目增加可选 `unlisted: boolean`（默认 false），`true` 的条目不得出现在发布索引——供后端分支与负例测试使用。

其余（`schemaVersion: 1`、id 正则、`stability` 条件约束、SHA-256 索引摘要、`baseUrl` 规则）沿用 [Z]。另新增人写描述 schema `schemas/catalog-descriptor.v1.json`：只含人负责的字段（owner、summary、constraints、antiPatterns、provenance、docs、examples 的 id/entry），**不含**任何可计算字段（package version、props、tokenDependencies、sha256），后者由编译器填入——这是 I3 在 schema 层面的落实。

---

## 4. 双读文档站与 Registry 产品设计

### 4.1 技术栈定稿：Fumadocs Core + MDX + Next.js 静态导出

| 需求 | Fumadocs + Next 静态导出的落地 | 若选 Astro Starlight 的代价 |
|---|---|---|
| 站点外壳 dogfood `@ob-foundry/workspace` | 同一 React 树直接渲染 `WorkspaceShell`；Fumadocs **Core（headless）** 只提供 page tree、MDX 管线、搜索——不使用 Fumadocs UI 主题，避免与我们的 shell 双重布局 | 外壳需作为 React island，跨 island 主题/状态协调；Starlight 布局 override 需跟踪上游 |
| 自定义 MDX → 干净 Markdown | `tooling/catalog` 用 unified + `remark-mdx` 在同一 `content/` 上注册投影器；Fumadocs 的 processed-markdown 能力作参考 | 需自建同样的投影器（差异不大） |
| 静态导出路由 | `output: 'export'` + `basePath: '/v/<release>'`；`[...slug]` 与 `/playground/[id]` 用 `generateStaticParams` 从 release model 枚举；`dynamicParams = false`，未知 slug 构建期即 404 | 默认静态，优势在此 |
| 搜索 | Fumadocs static search：构建期导出 Orama 索引 JSON，浏览器加载；**中文需 `@orama/tokenizers/mandarin` 分词器**，否则中文检索失效（显式风险项） | Pagefind，同样需验证 CJK |
| 机器文件 MIME | **不经 Next 生成**：由 `tooling/catalog` 写入 `.release/<ver>/`，Next 构建后由组装步骤拷贝进 `out/v/<ver>/`；`release/mime.json` 声明 `.md→text/markdown; charset=utf-8`、`.txt→text/plain; charset=utf-8`、`.json→application/json`、`schemas/*.json→application/schema+json`，部署适配器（Nginx/S3/CDN）由此生成，`verify:release` 用严格 MIME 的本地静态服务器回放 | 同 |
| 零 JS 可读 | 所有内容页为 Server Component 预渲染 HTML；`<Demo>` 是唯一 client island，旁边永远渲染静态代码块与"预期结果"文字；playground 页无 JS 时显示示例源码与状态矩阵截图替代文字 | 同 |

**裁决**：Fumadocs Core + Next.js（App Router）静态导出。决定性理由是 [Z] §4 评分中占 30% 权重的"React 实例复用"：站点、playground、消费测试用的是**同一份**已打包组件。**已知代价**：Next 静态导出不支持中间件/ISR/请求头协商；每个 release 一次完整构建；Next 大版本升级有维护成本。退路：Fumadocs 的 Vite 系宿主（TanStack Start），只需替换站点适配层，release model 与 `tooling/catalog` 不变。

### 4.2 人的体验

站点外壳即 `WorkspaceShell`（I5）：

```text
┌────┬───────────────┬──────────────────────────────┬──────────────┐
│Rail│ Sidebar        │ Main（阅读列 ≤ 72ch / 矩阵满宽）│ Inspector    │
│Docs│ page tree /    │ MDX 正文、Demo island、         │ owner、稳定性、│
│Cat.│ 目录过滤器      │ Props 表、状态矩阵              │ 出处、版本、   │
│Tok.│               │                              │ 复制 import、  │
│Play│               │                              │ raw/JSON 链接 │
│Show│               │                              │              │
└────┴───────────────┴──────────────────────────────┴──────────────┘
      ← ResizableSplit（宽度持久化 key: ob-docs:split:v1）→
```

| 路由（相对 `/v/<release>/`） | 内容 | 数据来源 |
|---|---|---|
| `docs/start` | 空白项目 → 安装 tokens + ui → 引 CSS → 一次主题切换；分 **Vite + Tailwind v3** 与 **Next + Tailwind v4** 两条路径 | `examples/consumers/*` 的真实文件 |
| `docs/catalog` | 按 layer/kind/language/stability/owner 过滤；搜索名称、导出符号、用途；键盘可导航 | 精简 registry index |
| `docs/frontend/<slug>` | 何时使用 / 何时不用、Demo、Props（从 `.d.ts` 生成）、constraints、antiPatterns、键盘与 ARIA 契约、出处 | release model 中该 item |
| `playground/<id>` | 可编辑受支持 props；**状态矩阵** = 变体 × {default, hover, focus-visible, active, disabled, loading} × theme × density，hover/focus 用真实事件驱动；URL query 可复现 | 示例文件 + 导出变体元数据 |
| `tokens` | Token Visualizer：选角色 → 原值、别名链、CSS 名、Tailwind 名、使用者反查、**四上下文实时对比徽标**（用 `StatusBadge` 显示 pass/fail）；字体样张含汉字/数字/代码；动效可播放并演示 reduced-motion | DTCG 四文件 + contrast report |
| `docs/adr/*`、`docs/recipes/*` | ADR（背景/备选/决定/后果/替代者）；迁移 recipe（旧调用 → 新调用、破坏性差异、回退版本、检查命令），首篇为"从 Tailwind v3 + `.dark` 应用迁入" | `content/` |
| `showcase/build-log` | **中性"Build Log & Diff Workbench"**：左栏项目列表（`ActivityRail` + `Table`）、中栏日志（`sunken` 面 + mono + tabular 时间戳）、右栏文件变更。v0.1 右栏为文件列表 + 纯文本 `<pre>`；Wave 1b 替换为 `UnifiedDiffBlock` | 合成 fixture，零业务名词 |

### 4.3 代理的体验

同一 origin、同一快照。所有路径相对 `baseUrl = <origin>/v/<release>/`：

| 路径 | 类型 | 生成规则 |
|---|---|---|
| `llms.txt` | `text/plain` | H1 + 一段摘要 + 分节链接（Start / Frontend / Backend / Registry / Tokens / Skill），全部绝对 URL 指向快照 |
| `llms-full.txt` | `text/plain` | 按导航顺序拼接全部 `raw/*.md`，每篇前置 `# <title>` + `Source: <raw URL>` + `Release: <ver>`；超过 1 MiB 时按 layer 分卷 `llms-full.frontend.txt`，**绝不静默截断** |
| `raw/<section>/<slug>.md` | `text/markdown` | MDX AST 投影：`<Demo id>` → 示例源码块 + "Expected:" 段；`<Props item>` → Markdown 表 + 原始 TS 签名块；`<StateMatrix>` → 状态列表；`<TokenRef path>` → `` `--ob-sys-…` `` + 值表。**未注册的 JSX/MDX 节点、残留 `import`/`export` 使构建失败** |
| `registry.json` | `application/json` | `{ schemaVersion, release, baseUrl, items[] }`，按 `id` 排序；`sha256` 为对应详情文件最终 UTF-8 字节的摘要 |
| `registry/<id>.json` | `application/json` | 完整 item（§3.5 修订后的 v1） |
| `schemas/{registry-index,registry-item,catalog-descriptor}.v1.json` | `application/schema+json` | Draft 2020-12，相对 `$ref` 可离线解析 |
| `tokens.json`、`tokens/index.json`、`tokens/<theme>/<density>.json` | `application/json` | `tokens.json` = dark/comfortable 全量自包含 DTCG；`index.json` 列出轴、默认值、版本 |
| `skills/ob-foundry/SKILL.md` | `text/markdown` | Agent Skills 格式（[Z] §3.4），步骤：读配置 → index → item → raw → 实现 → 运行仓库检查 → 缺口上报 |
| `examples/<id>/**` | 原样 | fixture 源文件，与文档代码块逐字节一致 |
| `release.json` | `application/json` | `{ release, sourceSha, builtAt: null, files: [{ path, sha256, bytes }] }`（`builtAt` 刻意置空以保证可复现） |

**根别名**：根路径下的机器文件（`/llms.txt`、`/llms-full.txt`、`/registry.json`、`/tokens.json`、`/raw/**`、`/schemas/**`、`/skills/**`）是当前 release 的**字节拷贝**，其内部 `baseUrl` 与链接仍指向 `/v/<release>/`，因此从根下载的索引不会混链两个版本。根 HTML（`/`、`/docs/*`）为生成的静态跳转页（`<meta http-equiv="refresh">` + `rel=canonical`）。缓存：`/v/**` `immutable, max-age=31536000`；根别名 `max-age=300`。

**`@ob-foundry/cli`**：协议的薄客户端（`foundry list|show|tokens|check`），**v0.1 不交付**（见 D4）；v0.1 的零安装基线是 HTTP GET + `SKILL.md`，任何代理工具都能用。

### 4.4 下游发现

下游仓库在 `AGENTS.md`/`CLAUDE.md` 等入口指令写一行"使用组织 UI/infra 前读 ob-foundry skill"，并把 `skills/ob-foundry/SKILL.md` 拷入其 agent skills 目录；项目配置文件 `.ob-foundry.json` = `{ "catalogBase": "<origin>", "release": "0.1.0" }`。代理以 lockfile 中实际安装的包版本为准选 release，禁止擅自升级。

---

## 5. SSOT 与防漂移构建流水线

### 5.1 事实所有权

| 事实 | 唯一权威输入 | 投影 | 反向校验 |
|---|---|---|---|
| 包名、版本、导出、props、类型 | `package.json#exports` + 打包后的 `.d.ts` | registry `api.*`、Props 表、raw | TS Compiler API 从 **dist 声明**抽取；descriptor 引用的 `symbol` 必须真实存在 |
| 视觉值与 token 依赖 | `tokens/src/*.tokens.json` + 组件 CSS | CSS、DTCG 四文件、Tailwind adapters、allowlist、visualizer、`tokenDependencies` | 编译器解析组件 CSS 中的 `var(--ob-*)`，沿别名求闭包；descriptor 不得手写 |
| 行为约束、出处、叙述 | `catalog/items/<id>.json` + `content/**/*.mdx` | HTML、raw、registry、llms | schema + 链接 + provenance 格式校验；人审语义 |
| 示例 | `examples/<id>/` 入口文件 | 文档代码块、registry `examples[].code`、Demo | 字节比对；fixture 在独立临时目录从 tarball 安装后运行 |
| 后端接口与测量（Wave 2） | 原生 API + `foundry.export.json` | registry backend 分支 | schema；无测量的性能声明拒绝发布 |

### 5.2 构建 DAG（Turborepo 任务）

```text
 [1] tokens#build ──────────────▶ dist/{css,dtcg,tailwind,allowlist.json,index.js}
         │                              │
         ▼                              ▼
 [2] ui#build ──▶ workspace#build      lint#allowlist（Stylelint/ESLint 读取 allowlist）
         │             │
         └─────┬───────┘
               ▼
 [3] packages#pack ──▶ .release/tarballs/*.tgz            （此后一切消费只用 tarball）
               ▼
 [4] catalog#extract  ── dist/*.d.ts + exports + 组件 CSS ──▶ .release/model/api.json, tokens-deps.json
               ▼
 [5] registry#build   ── descriptors + model + examples + content ──▶ .release/<ver>/{registry,raw,llms*,schemas,tokens,skills,examples,release.json}
               ▼
 [6] docs:build       ── next build (output:export, basePath=/v/<ver>) 读取 .release/model ──▶ apps/docs/out/
               ▼
 [7] release#assemble ── out/ + .release/<ver>/ ──▶ .release/site/{v/<ver>/**, 根别名, mime.json}
               ▼
 [8] verify:release   ── 严格 MIME 静态服务器 ──▶ 链接/MIME/schema/sha/无残留 MDX/404；消费 fixtures；Playwright；协议回放；双构建字节比较
```

`docs:build` 与库的 `build` 刻意异名，避免 "docs → registry → 全仓 build → docs" 环（[Z] §4.1）。Turbo 输入显式声明跨包文件（`catalog/**`、`content/**`、`examples/**`、`skills/**`、`schemas/**`），环境变量 `FOUNDRY_RELEASE`、`FOUNDRY_ORIGIN` 进入缓存键。

### 5.3 CI 门禁与发布事务

**PR 必过**：`pnpm install --frozen-lockfile` → `pnpm lint`（含 depcruise）→ `pnpm test`（Vitest 单测 + 交互）→ `pnpm test:negative`（全部负例必须以预期规则 ID 失败）→ `pnpm build` → `pnpm registry:build` → `pnpm docs:build` → `pnpm verify:release`。

**负例门禁**（每个都是 `tooling/**/fixtures/negative/Nxx-*` 下的独立 fixture + `expected.json {tool, ruleId, exitCode}`）：原始 hex、任意 Tailwind 值、字面量 style、未知 `--ob-*`、`--ob-ref-*` 泄漏、全局选择器、缺亮色 context、对比不达标、重复 id、descriptor 引用不存在导出、悬空 token 依赖、示例字节不一致、未注册 MDX 节点、短 SHA 出处、索引摘要不符、反向依赖/源仓路径、`.md` 被当 HTML 返回。完整清单与编号见执行计划 §M1/§M4。

**发布事务**：同一提交无缓存构建两次，`.release/site/**` 逐字节一致（无时间戳、无绝对路径）→ 精确版本包发布到 registry → 快照 `/v/<ver>/` 一次性上传（已存在且摘要不同则拒绝覆盖）→ 原子切换根别名。失败保留旧根；回滚即把根别名指回上一 release。

---

## 6. 风险与诚实取舍

| 风险 / 代价 | 影响 | 缓解 |
|---|---|---|
| 组件不用 Tailwind 编写，贡献者需写原生 CSS | 开发速度略降 | 变量白名单 + Stylelint 自动提示；组件 CSS 体量小（v0.1 估计 < 15KB） |
| 未分层 CSS 在 v3 消费方中依赖单类特异性 | 消费方若用同特异性类覆盖颜色，结果取决于顺序 | 定制面契约（§2.4-3）明确不支持工具类改色；文档给出 `comp.*` 覆盖方式 |
| Geist 未安装时字形回退 | 视觉不一致 | 第二位 `Inter`；文档站自托管；v0.2 评估 `fonts.css` |
| Orama 中文分词 | 中文搜索失效 | M3 验收含中文查询用例；mandarin tokenizer 不可用则降级为字符 n-gram |
| `sys.*` 提案值未经实机验证 | 可能需微调 | M1 对比门禁为最终裁判；值调整不改路径，不算破坏性变更 |
| `ResizableSplit` 原实现 468 行，行为边界多 | 抽取丢行为 | 执行计划列出 9 条必须保留行为与对应测试 |
| React 18/19 双 peer | 测试矩阵翻倍 | 仅两套消费 fixture；组件禁用 19 独占 API |
| 静态导出每 release 全量构建 | 构建时长随内容增长 | Turbo 远程缓存；v0.x 内容量小 |

---

## 7. 版本与治理

- **包版本**：Changesets，前端四包 `fixed` 同步版本于 0.x；1.0 后解除。
- **目录 release**：独立于包版本的语义版本（v0.1 两者均为 `0.1.0`）。registry item 的 `package.version` 记录精确包版本。
- **稳定性**：v0.1 全部条目 `experimental`；升 `stable` 须有 owner、`compatibility` 字段与迁移策略（schema 强制）。
- **ADR**：`content/adr/0001-docs-stack.md`、`0002-token-scoping-and-tailwind-compat.md`、`0003-registry-schema-v1-amendments.md` 在 M0/M1 落地，引用本 RFC。

---

## 8. Owner Decision Gate（Stage 3 执行前需签字）

> 每项给出 **Recommended**；未签字时执行计划按 Recommended 推进，但 M0 结束前必须确认 D1 与 D5（它们影响包名、发布地址与出处披露，返工成本最高）。

### D1 · 包作用域与仓库品牌
- **Recommended：`@ob-foundry/*`，发布到组织私有 npm registry**（GitHub Packages 或自建 Verdaccio，由 Owner 指定）；仓库名 `ob-foundry`。
- 备选：组织统一 scope（如 `@<org>/foundry-*`）。
- 取舍：`@ob-foundry` 与仓库/文档品牌一致、代理检索词唯一；代价是多维护一个 scope 的发布凭据。改名在 v0.1 发布后成本陡增（registry、SKILL.md、下游 lockfile 全部依赖包名）。同时需确定 Go module path 前缀（Wave 2 用）。

### D2 · 文档站技术栈
- **Recommended：Fumadocs Core（headless）+ fumadocs-mdx + Next.js App Router 静态导出**。
- 备选：Astro Starlight。
- 取舍：Fumadocs 让站点与 playground 直接运行同一份 React 包（dogfood I5 的前提），代价是 Next 升级维护与"每 release 全量构建"；Starlight 默认静态、内容维护更轻，但站点外壳需以 island 形式嵌入，跨 island 主题与状态要额外协调。release model 与 `tooling/catalog` 与站点框架解耦，日后切换只换站点层。

### D3 · Wave 1a（v0.1）与 Wave 1b 的切分
- **Recommended：v0.1 = tokens + P0 UI（Button、IconButton、Badge、StatusBadge、Field/TextInput、Select、Checkbox、Table + EmptyState/LoadingState、SafeImage）+ `ResizableSplit`/`WorkspaceShell`/`ActivityRail`/`ime` + 双读文档站 + 下游消费与代理冒烟；Wave 1b = `ChatComposer`、`SimpleMarkdown`、`UnifiedDiffBlock`、Overlay（Dialog/Drawer/Popover/Toast/Tooltip）、`FilterBar`/分页 Table、`@ob-foundry/client-core`**。
- 备选：v0.1 只做 [Z] 原定 4 个条目（Button、StatusBadge、WorkspaceShell、SplitPane），或一次性含 1b。
- 取舍：Recommended 刚好覆盖文档站 dogfood 所需的全部构件与 [A] 的全部 P0，并包含三个真实抽取条目（`ResizableSplit`、`ime`、`ActivityRail`），满足 [Z] "至少一个抽取项端到端采用"；1b 项全部是 High 耦合或需要 Overlay 焦点基础设施，推后可让 v0.1 的契约先被验证。4 条目方案太薄，无法支撑站点外壳与表单；全量方案把 Overlay/SSE 的不确定性带进首发。

### D4 · `@ob-foundry/cli` 是否进入 v0.1
- **Recommended：推迟到 v0.1.1**；v0.1 零安装基线 = 静态 HTTP（`llms.txt` → `registry.json` → `registry/<id>.json` → `raw/*.md`）+ `SKILL.md`。
- 取舍：CLI 不提供 HTTP 之外的新能力，却引入第二个需要版本兼容、离线缓存与退出码契约的发布物；M5 的协议回放脚本已覆盖 CLI 将要做的只读路径。v0.1.1 以协议回放脚本为基础实现 `foundry list|show|tokens|check`。

### D5 · 文档站可见性与出处披露
- **Recommended：v0.1 部署在组织内网静态主机，代理可无交互登录直接 GET（网络层访问控制，或只读 token 头）；registry 展示完整 provenance（含 `rule-studio` commit/path）**。公网镜像推迟，届时以投影规则隐藏内部出处。
- 备选：公网 + 出处脱敏；或内网 + SSO 浏览器登录。
- 取舍：SSO 交互登录会让编码代理无法抓取机器文件，直接破坏 M5；公网发布需要出处脱敏与许可审查，v0.1 不值得承担。需要 Owner 指定托管目标（决定 `mime.json` 的部署适配器）与 `FOUNDRY_ORIGIN`。

---

## 9. 与 Phase-1 报告的对应关系

| 本 RFC 节 | 依据 |
|---|---|
| §1.1、§1.3 | [A] 决策表、§3 漂移计数、§4 Excluded 清单、§5 P2 |
| §2.1–2.3 | [A] §3 视觉证据表；[Z] §1、§2.1 |
| §2.4–2.6 | [A] §5 `@ob-foundry/ui` 行（"预编译/作用域 CSS 或 Tailwind preset"）；[Z] §2.2–2.3 |
| §3 | [A] §5 包边界表；[Z] §4.1 仓库边界与命令 |
| §3.5 | [Z] §3.3 schema（修订） |
| §4–§5 | [Z] §3、§4、§4.2 |
| §8 D3 | [A] §4 优先级；[Z] §5 v0.1 门槛 |
