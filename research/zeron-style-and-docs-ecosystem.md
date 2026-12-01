# ob-foundry v0.1 · 设计语言与人机双读基础设施蓝图

**建议采用 Fumadocs Core + MDX、Next.js 静态导出、pnpm workspace 和 Turborepo。** 第一版交付一条完整的采用路径：开发者从组件状态矩阵选出合适用法，编码代理从同一版本的目录找到相同的公开导入，两者复制的示例都能在空白消费项目中通过测试。前端和后端共用目录、版本解析与发布流程，各自保有原生类型、测试和发布工具。

核查日期为 2026-12-01。第 1 节是对公开 HTML、样式表、页面脚本和固定提交的原生应用源码的观察。其余章节是 ob-foundry 的设计提案。框架得分是基于需求的工程判断。本文仅检查当前工作树和公开 HTTP 资源，尚未验证 `rule-studio` 中的候选组件。文中包名、版本路径及示例域名均为拟议契约。

## 1. Zeron 的视觉语言来自哪里

官网有两套尺度。外层面向第一次来访的读者，标题、说明和工作区演示之间留出较大距离。演示内部同时放置项目树、对话、差异审阅与输入区，让读者在一个视口判断任务进度。对文档站最值得借鉴的是这个切换：阅读指南时保留行宽和段间距，比较组件状态或查看接口时才提高密度。[官网](https://zeron.sh/)

| 直接观察 | 可核对的证据 | ob-foundry 的取舍 |
| --- | --- | --- |
| 近黑画布上以明度区分层级 | 全站 `:root` 定义 page-bg `#08080a`、window `#0e0e10`。两层 surface 分别叠加约 3%、6% 白色，边框另有 subtle、normal、strong 三档。主按钮用近白底与深字。[页面基础 CSS](https://zeron.sh/_astro/Base.BT5v4uA1.css) | 文档画布、导航面板、浮起控件和菜单各用具名 surface。低对比分隔线用于分组；识别控件所必需的边缘有独立的高对比角色。 |
| 灰阶承载文字，颜色标记特定含义 | 正文 `#ededef`，次级和三级字色为同色加透明度。紫色 accent `#9277b0`、soft `#b9a3d2`，成功色 `#34d399`。差异面板有增删符号及计数。站点声明 dark，主题演示另有浅色方案。[基础 CSS](https://zeron.sh/_astro/Base.BT5v4uA1.css) · [主题演示 CSS](https://zeron.sh/_astro/index.C_bKnJ6q.css) | docs 同时发布亮、暗两张语义表；焦点、文本链接、成功、警告、错误分别命名。diff 的符号、状态图标和文字在单色显示时也能辨认。 |
| 阅读与操作面板的排版有不同尺度 | 内联字体声明为 Geist 与 Geist Mono，可变字重 100–900；正文 16px / 1.6，二级标题 28–40px。演示窗口基准 13px；代码和快捷键用等宽，星标计数显式设置等宽数字。[HTML 与字体声明](https://zeron.sh/) · [字号与数字](https://zeron.sh/_astro/Base.BT5v4uA1.css) · [工作区尺寸](https://zeron.sh/_astro/index.C_bKnJ6q.css) | 用 sans 写标题、标签和指南，mono 用于路径、命令、类型和键帽。耗时、列对齐计数启用 tabular figures。中文段落补系统 CJK 字体，数字列表单独设置数字样式。 |
| 营销页面宽松，桌面示意图紧凑 | 页宽上限 1200px、外侧 gutter 20–40px、导航高 60px、段间 88–152px，圆角梯度 4/6/8/12px。桌面模拟窗 `.zw` 的设计尺寸为 1320×840，内部能同时看到项目、聊天、变更。[基础 CSS](https://zeron.sh/_astro/Base.BT5v4uA1.css) · [演示 CSS](https://zeron.sh/_astro/index.C_bKnJ6q.css) · [页面](https://zeron.sh/) | 宽屏显示导航、内容和检查器；正文限宽，矩阵允许占满内容区。窄屏将检查器折叠成详情，导航进入抽屉，按真实容器布局，不缩放整幅桌面图。 |
| 快捷键是信息层，焦点是独立的视觉状态 | 模拟窗显示 ⌘N、⌘K 和测试通过数。页面真正的主题按钮有 radio 语义，脚本更新 `aria-checked`、tabIndex 并响应方向键；全局 `:focus-visible` 使用 2px outline 与 3px offset。键帽文案仅能证明展示了快捷键。[页面与脚本](https://zeron.sh/) · [焦点样式](https://zeron.sh/_astro/Base.BT5v4uA1.css) | 搜索入口显示当前平台的按键，实际注册 Cmd/Ctrl+K；方向键浏览、Enter 选择、Esc 关闭并还原焦点。鼠标、触屏均保留可见入口。 |

**原生应用提供了比截图更具体的设计规则。** 官网页脚链接的架构文档描述了 Rust 宿主及 Luau 界面。固定提交 `7ac34e0b3558c1691b3ed399c539ccf58797ccf0` 中，Surface 有 plain、sunken、raised、overlay；浮层组合边框、阴影和背景模糊，选中行可以只加底色，卡片可增加环线与阴影。selection 在 hover 后保持，focus 则应独立可见。官网 CSS 中可见局部字面量；原生应用的规则和测试有明确作用范围。[架构](https://github.com/zeronsh/zeron/blob/7ac34e0b3558c1691b3ed399c539ccf58797ccf0/ARCHITECTURE.md) · [Surface recipe](https://raw.githubusercontent.com/zeronsh/zeron/7ac34e0b3558c1691b3ed399c539ccf58797ccf0/apps/zgx/ui/ds/surface.luau)

原生指南将主题值、类型化变体和界面调用分层。嵌套边缘取外圆角减内缩，固定几何使用具名值。其测试挂载 gallery、切换页面与状态，并收集运行时 design lint 告警，覆盖度因而取决于哪些界面被挂载。同一提交的 README 列出 hair、snug 两个间距补档，实现还列有 tight。这个小差异解释了为什么 Foundry 的 token 表与 props 表应自动生成，设计理由则留给作者。[设计规则](https://github.com/zeronsh/zeron/blob/7ac34e0b3558c1691b3ed399c539ccf58797ccf0/apps/zgx/README.md#the-design-systems-rules) · [实际 token 声明](https://raw.githubusercontent.com/zeronsh/zeron/7ac34e0b3558c1691b3ed399c539ccf58797ccf0/apps/zgx/ui/ds/tokens.luau) · [设计 lint 测试](https://raw.githubusercontent.com/zeronsh/zeron/7ac34e0b3558c1691b3ed399c539ccf58797ccf0/apps/zgx/tests/design_lint.rs)

复核时先读取主页的 `link[rel=stylesheet]` 与内联 `@font-face`，再查 `:root`、`.zw`、`:focus-visible` 与主题 radio 的监听器。资源名含构建指纹，改版后从主页重新定位。上述数据为已交付 CSS 的声明值，透明层的最终像素取决于底色；本次未对原生应用做实机体验或网页全站可访问性认证。

## 2. Web Design Token Spec · v0.1 草案

### 2.1 语义角色与组合规则

设计系统维护者拥有原始值，组件维护者选择角色。命名分为 `ref.*`（调色与量纲）、`sys.*`（按主题或密度解析的角色）、必要时的 `comp.*`（某个公开组件可覆盖的槽）。CSS 映射为 `--ob-<path-with-hyphens>`。路径构建时查重，调整数值保留路径；删除或改变含义须提供迁移和版本说明。

| 角色族 | 首版暗色 / 亮色提案（sRGB） | 用途和可测行为 |
| --- | --- | --- |
| `sys.surface.{canvas,panel,raised,overlay}` | 暗 `#0c0c10 / #16161a / #212127 / #292930`；亮 `#f5f5f7 / #ffffff / #fafafd / #ffffff` | 普通面板用填色和发丝线；raised 配边缘，overlay 增加 shadow 与层序。阴影在 forced-colors 下退化为系统边缘。overlay 始终提供不透明底色。 |
| `sys.ink.{primary,secondary,muted}` | 暗 `#ededef / #c0c0c9 / #a5a5b0`；亮 `#202025 / #393941 / #52525e` | 标题、说明、辅助信息按阅读顺序递降；禁用态另设角色。每一对允许的前景/背景进入测试表。 |
| `sys.border.{subtle,default,control}` | 暗 `#292930 / #373740 / #858591`；亮 `#e6e6ea / #d2d2da / #737380` | subtle 用于辅助分组，control 用于必须识别的输入边界。1px 线条走 `sys.stroke.hairline`。 |
| `sys.action.{accent,hover,pressed,selected,focus}` | accent 暗 `#b9a3d2`、亮 `#684a84`。hover/pressed 在 panel 上逐级增加明度差，selected 为持久状态，focus 为独立环 | 主 CTA 使用反相前景与填色。disabled 停止触发，focus-visible 叠在 selected 之上。选中行同时暴露 `aria-current` 或相应控件的 selected 状态。 |
| `sys.status.{success,warning,danger,info}` | 文字色暗 `#34d399 / #edc678 / #f39b9b / #a1c4ef`；亮 `#176649 / #765400 / #9f3035 / #315c91` | 图标+文字表示状态；颜色弱化或主题变化后依然能区分。带色浅底另建经验证的 fg/bg 对。 |
| 排版与几何 | 字号 12/14/16/20/28/36，正文行高 1.6，控件 1.35；间距 2/4/8/12/16/24/32/48/64；半径 4/6/8/12；阴影只设 raised/overlay | 12 用于辅助标签，文档正文 16 起步并以 rem 输出。compact/comfortable 行高 32/40，命中区域和键盘焦点可单独扩大。 |
| 动效与层序 | `sys.motion.{fast,normal}` 120/180ms；`sys.layer.{base,sticky,popover,modal}` 为 0/10/20/30 | 位移与过渡尊重 reduced-motion。popover、modal 通过统一 portal 并继承主题。图表和正文拥有相同的有限状态色。 |

用 WCAG 的 sRGB 相对亮度公式计算，暗色 panel 上 primary/muted/accent 分别为 **15.43 / 7.40 / 7.93**，亮色 panel 上为 **16.22 / 7.70 / 7.24**。CI 按实际允许组合检查普通文字 ≥4.5:1、大字 ≥3:1、识别控件及状态必需的非文本对比 ≥3:1；装饰线不冒充可识别控件的唯一线索。半透明色先按绘制顺序合成再算；对照矩阵包括 hover、focus、selected 与 overlay。[WCAG 2.2 对比与非文本对比](https://www.w3.org/TR/WCAG22/#contrast-minimum)

### 2.2 输入、校验与输出

采用 Design Tokens Community Group 的 **2025.10 Format 与 Color**。其身份为 W3C 社区组最终报告。颜色使用结构化 `colorSpace/components/alpha`，尺寸使用 `value/unit`，别名用花括号全路径。暗/亮以及 compact/comfortable 是两条独立轴：生成器合并基础文件和每轴唯一覆盖，拒绝跨轴写同一键，再校验四个组合。默认 `/tokens.json` 给出暗色 comfortable 的完整、自包含 DTCG 文件；另发 `/tokens/{theme}/{density}.json` 和带默认值、可用轴及版本的 `/tokens/index.json`。每份 DTCG 文件内均可解析全部别名。[Format](https://www.designtokens.org/tr/2025.10/format/) · [Color](https://www.designtokens.org/tr/2025.10/color/) · [多上下文 Resolver](https://www.designtokens.org/tr/2025.10/resolver/)

以下最小文件同时演示两个类型。完整文件纳入上表的角色，原始值集中在 ref 层。

```json
{
  "ref": {
    "panel": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [0.086275, 0.086275, 0.101961], "alpha": 1 } },
    "space2": { "$type": "dimension", "$value": { "value": 0.5, "unit": "rem" } }
  },
  "sys": {
    "surface": { "panel": { "$type": "color", "$value": "{ref.panel}" } },
    "space": { "inset": { "$type": "dimension", "$value": "{ref.space2}" } }
  }
}
```

下面是 Foundry 为上述两种叶节点制订的 **JSON Schema 2020-12 项目子集**，可对最小文件直接验证。项目要求叶上显式标型，采用小写起始的无歧义路径。扩展到其余族时为 fontFamily、fontWeight、number、duration、shadow 等注册相应的 DTCG 类型验证器。图遍历另查目标存在、同型、有向无环、所有上下文均闭合，这些关系无法仅靠结构 schema 校验。[JSON Schema 2020-12](https://json-schema.org/draft/2020-12)

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$ref": "#/$defs/group",
  "$defs": {
    "alias": { "type": "string", "pattern": "^\\{[a-z][A-Za-z0-9]*(\\.[a-z][A-Za-z0-9]*)+\\}$" },
    "group": {
      "type": "object", "minProperties": 1, "additionalProperties": false,
      "patternProperties": { "^[a-z][A-Za-z0-9]*$": { "oneOf": [{ "$ref": "#/$defs/group" }, { "$ref": "#/$defs/leaf" }] } }
    },
    "leaf": {
      "type": "object", "required": ["$type", "$value"], "additionalProperties": false,
      "properties": { "$type": { "enum": ["color", "dimension"] }, "$value": {}, "$description": { "type": "string" } },
      "allOf": [
        { "if": { "properties": { "$type": { "const": "color" } } }, "then": { "properties": { "$value": { "oneOf": [{ "$ref": "#/$defs/alias" }, { "$ref": "#/$defs/color" }] } } } },
        { "if": { "properties": { "$type": { "const": "dimension" } } }, "then": { "properties": { "$value": { "oneOf": [{ "$ref": "#/$defs/alias" }, { "$ref": "#/$defs/dimension" }] } } } }
      ]
    },
    "channel": { "type": "number", "minimum": 0, "maximum": 1 },
    "color": {
      "type": "object", "required": ["colorSpace", "components"], "additionalProperties": false,
      "properties": { "colorSpace": { "const": "srgb" }, "components": { "type": "array", "minItems": 3, "maxItems": 3, "items": { "$ref": "#/$defs/channel" } }, "alpha": { "$ref": "#/$defs/channel" } }
    },
    "dimension": {
      "type": "object", "required": ["value", "unit"], "additionalProperties": false,
      "properties": { "value": { "type": "number" }, "unit": { "enum": ["px", "rem"] } }
    }
  }
}
```

CSS 是生成物。每个主题容器同时重声明需要重新取值的别名，以支持嵌套的双主题预览。Tailwind v4 adapter 生成与 CSS 共用的语义名称，`@theme inline` 让工具类在使用元素上取值；任意下游项目可直接消费 CSS 包而无须安装 Tailwind。[Tailwind theme variables](https://tailwindcss.com/docs/theme)

```css
/* @ob-foundry/tokens/css 的生成物节选 */
:root, [data-theme="dark"] { --ob-sys-surface-panel: #16161a; }
[data-theme="light"] { --ob-sys-surface-panel: #fff; }
:root, [data-density="comfortable"] { --ob-sys-space-inset: 0.5rem; }
[data-density="compact"] { --ob-sys-space-inset: 0.25rem; }

/* @ob-foundry/tokens/tailwind，由宿主在 Tailwind v4 入口引入 */
@theme inline {
  --color-panel: var(--ob-sys-surface-panel);
  --spacing-inset: var(--ob-sys-space-inset);
}
/* bg-panel、p-inset 及直接使用 var(--ob-sys-...) 的组件等价 */
```

### 2.3 把规则放到会失败的地方

| 执行位置 | 查什么 | 负例与修复 |
| --- | --- | --- |
| Stylelint 自定义规则，遍历 PostCSS 声明和值 AST | color、fill、stroke、border、shadow、background 含嵌套颜色函数或字面量；padding/margin/gap/radius/font-size/duration 含未经批准的尺寸；未知变量及 `ref` 泄漏 | `padding: 8px` → `var(--ob-sys-space-inset)`；`border: 1px solid #444` 三个槽分别解析并验证。允许 inherit、currentColor、透明、0 等有明确属性语义的值。 |
| ESLint 的 TSX AST 与 class variant 检查 | 检查 `style`、CSS-in-JS、`className`、clsx/cva 的静态分支与模板；颜色/间距/字号等受控类只能来自生成的许可集。无法枚举的动态类要求改为类型化变体 | `bg-[#16161a]`、`p-[7px]`、`text-red-500`、`style={{gap: 7}}` 均失败。布局方向、flex、grid 保留。 |
| 构建与渲染测试 | 验证 DTCG/别名/模式、CSS 与 Tailwind 映射一一对应；浏览器挂载所有示例与状态，抽取 computed style、主题继承、焦点及可访问名称 | 模拟改名、漏配亮色、阴影夹带 rgba、CSS fallback 偷加颜色和 portal 丢失主题，各有失败 fixture。 |

只豁免生成目录与经核准的第三方样式源。运行时拖动宽度等数据可以写受控私有变量，限定单位与范围；静态组件内的例外记录属性、原因、owner 与失效版本，CI 报告清单。代码审查聚焦“选择了哪个角色”，避免把任意字面值改成同样任意的新 token。

## 3. 一个产品，两条采用路径

### 3.1 人的路径：先看表现，再检查契约

| 入口 | 使用者要做的事 | 读取的材料 |
| --- | --- | --- |
| `/docs/start`、`/docs/guides` | 从空白项目安装 tokens 和一个包，导入 CSS，进行一次主题切换。架构图解释 FE/BE 依赖方向；ADR 记录背景、备选、决定、后果及替代者。迁移页给旧调用、新调用、破坏性差异、回退版本与检查命令。 | 固定版本安装清单、消费 fixture、ADR/recipe Markdown |
| `/docs/catalog` | 按 layer、kind、语言、owner、stability 筛选。搜索名称、导入符号、用途和旧名称，结果可键盘导航。前后端共用版本选择和 URL。 | 精简 registry index、构建时搜索索引 |
| `/docs/frontend/status-badge` 等条目页 | 左侧树定位条目，中间查看何时使用、运行示例与 API，右栏查看 owner、稳定性、来源和版本。可复制 import、切换到原始 Markdown 或 JSON。 | 同一 item、作者说明和 fixture |
| `/playground/<id>` | 可编辑受支持的 props，展示对应源码。举例：分栏有 horizontal/vertical，覆盖窄屏、超长中文、空内容、键盘调整和最小宽。状态矩阵列出适用状态；用浏览器事件触发 hover/focus，以真实禁用属性测试 disabled。切主题/密度保留选择，URL 参数可复现。 | 公开包、导出变体、测试场景与实际示例文件 |
| `/tokens` | 选择语义角色，查看原值、别名链、CSS 名称、使用者和实际背景上的对比值。字体样张含汉字/数字/代码；间距与行高同比例预览，动效可播放并演示 reduced-motion。 | 对应上下文的 DTCG 文件、依赖反查及 CI 对比矩阵 |
| `/docs/backend/…` | 由接口转到可运行 quickstart、故障模型、基准条件、RFC 和迁移。尚未发布的提案在 RFC 区可见，目录查询默认只返回可用构件。 | 同一 registry 的后端分支，按原生格式呈现协议和基准 |

文档站通过发布包的 `exports` 使用相同 WorkspaceShell、SplitPane、Button 和 StatusBadge。以站内导航折叠、检查器开关和状态标签作为第一批真实调用；PR 若能在 playground 运行却不能在站内使用，应先修公开 API。阅读页在关闭 JavaScript 时仍提供正文、静态示例、参数与机器端链接；交互只在需要的区域加载。

### 3.2 代理的路径：发现、选版本、取条目、在消费方验证

构建输出放在同一 origin。根入口是当前发布的别名。`/v/0.1.0/` 是不可变快照，包含该版 docs、raw、registry、schemas、tokens、示例与技能。条目中的相对链接统一基于 index 给出的绝对 `baseUrl` 解析；索引即使从根下载也只链接同一快照。消费项目锁定 catalog release 和已安装包版本，发现不兼容就报告匹配版本。

| HTTP 入口 | 媒体类型和用途 | 生成规则 |
| --- | --- | --- |
| `/llms.txt` | UTF-8 `text/plain`，H1 和摘要，链接安装、FE、BE、registry、tokens 与 skill | 从发布导航和目录生成，优先短入口，绝对 URL 直接指向快照。llms.txt 是发现约定，主动发现还需要下游配置。[llms.txt 提案](https://llmstxt.org/) |
| `/llms-full.txt` | UTF-8 `text/plain`，按章节合并当前版全部已发布文档 | 每篇附标题、版本和 canonical raw URL；小上下文按需读 raw。完整文件不静默截断，增长后增加按层的分卷。 |
| `/raw/<slug>.md` | UTF-8 `text/markdown`，可直接 GET；含 props、代码、约束和引用 | 从已处理的文档 AST 导出；交互控件替换为同一示例的代码、步骤与预期结果。拒绝残留 MDX import、JSX、自定义标签和站点导航。 |
| `/registry.json`、`/registry/<id>.json` | `application/json`，先筛索引，再抓一个详情 | 索引提供 `schemaVersion, release, baseUrl, items[]`，每条含 `id, kind, layer, language, package, version, stability, summary, href, sha256`。按 ID 排序，详情摘要为最终 UTF-8 字节的 SHA-256。 |
| `/schemas/{registry-index,registry-item}.v1.json` | `application/schema+json`，供编辑器、CLI、CI 校验 | 使用 JSON Schema 2020-12；相对引用均能从离线镜像解析。URL 路径主版本与条目 `schemaVersion` 对应。 |
| `/tokens.json`、`/tokens/index.json` | `application/json`，默认主题交换文件与上下文发现 | 由 §2 的同一个编译器生成。额外的 provenance、对比值及使用位置分别放入 registry 或报告。 |
| `/skills/ob-foundry/SKILL.md`、`/examples/<id>/…` | Markdown 指令、可下载或浏览的 fixture 文件 | 与 docs 发布一起打包；fixture 含入口、依赖、命令和预期输出。站内展示的代码从入口文件读取。 |

### 3.3 Registry 契约

shadcn 的 registry 展示了按条目分发依赖与示例的做法，Backstage 的 descriptor 展示了 kind 与 ownership 的分离。Foundry 选用“安装发布包，按条目读契约”的分发方式，React、Go 与 Python 共享检索，但遵循各自包管理器的安装语义。[shadcn registry item](https://ui.shadcn.com/docs/registry/registry-item-json) · [Backstage catalog descriptor](https://backstage.io/docs/features/software-catalog/descriptor-format/)

下面是拟议 **item 的 wire example**。StatusBadge 在示例中是 Foundry 原创建模样本。真实抽取项必须填写源仓库、完整 commit、路径、许可或内部使用依据、变更摘要及负责团队；没有审核过的出处不能宣称已经完成抽取。对外可读的部署仅投影允许披露的来源元数据。

```json
{
  "schemaVersion": 1,
  "id": "fe.status-badge",
  "kind": "react-component",
  "layer": "frontend",
  "language": "typescript",
  "summary": "以图标和文本呈现任务状态",
  "owner": "frontend-infra",
  "stability": "experimental",
  "package": { "ecosystem": "npm", "name": "@ob-foundry/ui", "version": "0.1.0" },
  "api": {
    "importPath": "@ob-foundry/ui",
    "symbol": "StatusBadge",
    "typeRef": "api/ui/StatusBadge.d.ts",
    "props": [
      { "name": "status", "type": "\"success\" | \"warning\" | \"danger\" | \"info\"", "required": true },
      { "name": "label", "type": "string", "required": true }
    ]
  },
  "tokenDependencies": ["sys.status.success", "sys.status.warning", "sys.status.danger", "sys.status.info", "sys.space.inset"],
  "constraints": ["在列表文本流中使用；由调用方提供本地化的可见状态词。"],
  "antiPatterns": ["禁止只用颜色传达状态。", "禁止把只读状态徽标用作可点击的筛选按钮。"],
  "examples": [{
    "id": "minimal", "entry": "examples/fe.status-badge/App.tsx",
    "fixture": "examples/fe.status-badge/", "command": "pnpm test",
    "code": "import { StatusBadge } from '@ob-foundry/ui';\nexport default function App() { return <StatusBadge status=\"success\" label=\"通过\" />; }"
  }],
  "docs": "raw/frontend/status-badge.md",
  "provenance": { "mode": "original", "origin": "ob-foundry" }
}
```

以下是可执行的 v1 核心 schema。生产生成器在此基础上对 `api.props[]`、provenance、示例与服务契约逐字段校验；代码类型描述以 `.d.ts` 为最终解释，联合类型、泛型和重载保留原始签名与链接，不强制翻译成 JSON Schema。索引采用同样的严格 envelope，`items` 用数组而非 JSON 对象键，保证同一 id 冲突能被检测。

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": ["schemaVersion","id","kind","layer","language","summary","owner","stability","package","api","constraints","antiPatterns","examples","docs","provenance"],
  "properties": {
    "schemaVersion": { "const": 1 },
    "id": { "type": "string", "pattern": "^(fe|be)\\.[a-z][a-z0-9-]*$" },
    "kind": { "enum": ["react-component","library","service-template","api-contract"] },
    "layer": { "enum": ["frontend","backend"] },
    "language": { "enum": ["typescript","go","python","rust"] },
    "owner": { "$ref": "#/$defs/text" }, "summary": { "$ref": "#/$defs/text" },
    "stability": { "enum": ["experimental","stable","deprecated"] },
    "compatibility": { "$ref": "#/$defs/text" },
    "deprecation": {
      "type": "object", "required": ["reason","migration","removeIn"],
      "properties": { "reason": { "$ref": "#/$defs/text" }, "replacementId": { "$ref": "#/$defs/text" }, "migration": { "$ref": "#/$defs/text" }, "removeIn": { "$ref": "#/$defs/text" } }
    },
    "package": {
      "type": "object", "additionalProperties": false, "required": ["ecosystem","name","version"],
      "properties": { "ecosystem": { "enum": ["npm","go","pypi","cargo","git"] }, "name": { "$ref": "#/$defs/text" }, "version": { "$ref": "#/$defs/text" } }
    },
    "api": { "type": "object" }, "tokenDependencies": { "$ref": "#/$defs/list" },
    "constraints": { "$ref": "#/$defs/list" }, "antiPatterns": { "$ref": "#/$defs/list" },
    "examples": { "type": "array", "minItems": 1, "items": {
      "type": "object", "required": ["id","entry","fixture","command","code"],
      "additionalProperties": { "$ref": "#/$defs/text" }
    } },
    "docs": { "$ref": "#/$defs/text" },
    "provenance": {
      "type": "object", "required": ["mode","origin"],
      "properties": { "mode": { "enum": ["original","extracted"] }, "origin": { "$ref": "#/$defs/text" } },
      "if": { "properties": { "mode": { "const": "extracted" } } },
      "then": { "required": ["commit","path","rights","changes"], "properties": { "commit": { "type": "string", "pattern": "^[0-9a-f]{40}$" }, "path": { "$ref": "#/$defs/text" }, "rights": { "$ref": "#/$defs/text" }, "changes": { "$ref": "#/$defs/text" } } }
    }
  },
  "allOf": [
    { "if": { "properties": { "stability": { "const": "stable" } } }, "then": { "required": ["compatibility"] } },
    { "if": { "properties": { "stability": { "const": "deprecated" } } }, "then": { "required": ["deprecation"] } }
  ],
  "oneOf": [
    { "properties": { "kind": { "const": "react-component" }, "id": { "pattern": "^fe\\." }, "layer": { "const": "frontend" }, "language": { "const": "typescript" }, "api": { "required": ["importPath","symbol","typeRef","props"], "properties": {
      "importPath": { "$ref": "#/$defs/text" }, "symbol": { "$ref": "#/$defs/text" }, "typeRef": { "$ref": "#/$defs/text" },
      "props": { "type": "array", "items": { "type": "object", "required": ["name","type","required"], "properties": { "name": { "$ref": "#/$defs/text" }, "type": { "$ref": "#/$defs/text" }, "required": { "type": "boolean" } } } }
    } } }, "required": ["tokenDependencies"] },
    { "properties": { "kind": { "enum": ["library","service-template","api-contract"] }, "id": { "pattern": "^be\\." }, "layer": { "const": "backend" }, "api": { "required": ["entrypoint","contractRef"], "properties": { "entrypoint": { "$ref": "#/$defs/text" }, "contractRef": { "$ref": "#/$defs/text" } } } } }
  ],
  "$defs": { "text": { "type": "string", "minLength": 1 }, "list": { "type": "array", "uniqueItems": true, "items": { "$ref": "#/$defs/text" } } }
}
```

目录的发行版本独立于每个包的版本。包的破坏性更改受各自版本策略管理；稳定条目需有 owner、兼容范围和迁移策略。废弃条目继续可查，附替代 id 或原因、迁移链接、计划移除版本。schema 主版本不兼容时 CLI 拒绝写入或生成，打印可支持的版本；同一主版本内新增字段通过显式 schema 更新和消费端兼容测试发布。

索引 schema 的最小实现如下。为减小第一次抓取量，索引的 `package` 是显示用名称字符串，`version` 是该包版本；详情才带生态和完整 API。生成器额外校验 origin、release 基址、href 与 id 的一一对应、id 唯一以及两处元数据完全一致。

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object", "additionalProperties": false,
  "required": ["schemaVersion","release","baseUrl","items"],
  "properties": {
    "schemaVersion": { "const": 1 }, "release": { "$ref": "#/$defs/text" },
    "baseUrl": { "type": "string", "format": "uri", "pattern": "^https?://.+/$" },
    "items": { "type": "array", "items": {
      "type": "object", "additionalProperties": false,
      "required": ["id","kind","layer","language","package","version","stability","summary","href","sha256"],
      "properties": {
        "id": { "type": "string", "pattern": "^(fe|be)\\.[a-z][a-z0-9-]*$" },
        "kind": { "enum": ["react-component","library","service-template","api-contract"] },
        "layer": { "enum": ["frontend","backend"] }, "language": { "enum": ["typescript","go","python","rust"] },
        "package": { "$ref": "#/$defs/text" }, "version": { "$ref": "#/$defs/text" },
        "stability": { "enum": ["experimental","stable","deprecated"] },
        "summary": { "$ref": "#/$defs/text" }, "href": { "type": "string", "pattern": "^registry/(fe|be)\\.[a-z][a-z0-9-]*\\.json$" },
        "sha256": { "type": "string", "pattern": "^[0-9a-f]{64}$" }
      }
    } }
  },
  "$defs": { "text": { "type": "string", "minLength": 1 } }
}
```

例如，消费方 GET `/registry.json` 后选择 `fe.status-badge`，将 `registry/fe.status-badge.json` 相对于 `baseUrl` 拼成 `/v/0.1.0/registry/fe.status-badge.json`。对下载字节核对摘要并校验 item 后，再用相同基址解析 `raw/frontend/status-badge.md`。这个过程只需要三个小请求；后端调用使用相同路径解析。index/item 的枚举由相同定义生成，以测试发现“只给其中之一添加了语言”的变更。

### 3.4 让下游代理真正发现它

每个组织项目的模板把 `skills/ob-foundry/SKILL.md` 分发到目标 agent 配置的 skills 目录，并在仓库入口指令中写明“使用组织 UI 或 infra 时读 ob-foundry skill”。已有项目通过一次 adoption PR 登记相同入口和 release；不支持 skill 自动发现的工具可直接从入口指令读取版本化 Markdown。项目配置只存 `catalogBase`、`release` 和可选离线镜像。首次选版用 lockfile 的实际依赖，避免代理擅自升级。[Agent Skills 格式与发现元数据](https://agentskills.io/specification)

```markdown
---
name: ob-foundry
description: 在组织项目创建或迁移工作区 UI、设计 token、后端基础设施时，查询版本化目录，使用公开导入并验证结果。
---

1. 从项目配置读取目录地址和 release，核对 lockfile 的包版本。
2. 在 registry.json 按 layer、用途和稳定性查 id。读取该 id 的详情与 raw 指南。
3. 按公开入口和最小示例实现，核对 constraints、antiPatterns 和 tokenDependencies。
4. 执行仓库的类型、token 与消费测试。若没有合适条目，记录缺口并向维护者提交需求。
```

可选 `@ob-foundry/cli` 为同一协议的薄客户端。示例：`foundry list --layer frontend --json`、`foundry show fe.status-badge --json`、`foundry tokens sys.surface.panel --theme light`、`foundry check --project .`。前三个只读，check 核对包版本、公开导入、token lint 与 schema；约定退出码 0 通过、1 使用违约、2 配置或数据不可用。离线按 release 和摘要复用已校验快照，无缓存时清楚报告缺失。代理也可用普通 GET 完成前三步，命令行不是站点依赖。示例中的 command 提供给读者，CI 只在已审查 fixture 与固定测试入口中执行。

### 3.5 后端进入同一本目录

以 **拟议的 `be.bounded-queue`** 为例。kind=library、language=go、package.ecosystem=go，`api.entrypoint` 存 Go import path，`api.contractRef` 指向导出的 API/行为文档；约束记录队列容量、满时策略、取消、关闭顺序、可观察指标与适用条件。最小例重现满队列和取消场景。本条目可与 React 组件一起检索，不需要填 props 或 UI token。

| Wave 2+ 类型 | 原生可验证来源 | 人与代理都需要的条件 |
| --- | --- | --- |
| Go/Rust 高并发库 | Go 模块/公开符号与 `go test -race ./...`；Cargo manifest、rustdoc 与 `cargo test --locked` | 所有权、取消/超时、背压、公平性；附饱和测试。报告吞吐及 p50/p95/p99，绑定 commit、硬件、运行时、并发度、负载、预热与原始结果。 |
| Python/TS 基础库 | pyproject、类型签名、pytest；或 npm exports、declarations、消费测试 | 记录 async 边界、支持版本、重试/幂等约定、降级条件、迁移路径。 |
| 服务模板、API 契约 | 带版本的模板、OpenAPI 3.1 文档或 JSON Schema、配置样例 | 演练启动、健康/就绪、优雅关闭、依赖中断及恢复。HTTP 契约做 lint、参考解析与破坏性 diff。模板在临时目录实例化并跑启动探针。 |

RFC/ADR 是可引用文档，未落地时标 proposed，发布后关联 item id 和实际 release。新增一种语言只增加“读取 manifest、提取类型、运行示例、产出相同 item”的适配器；后端代码不依赖 React、Tailwind、Node 打包或文档框架。可展示架构草案和 benchmark 方法，性能承诺须链接可复核的测量记录。[OpenAPI 3.1.1](https://spec.openapis.org/oas/v3.1.1.html)

## 4. 文档与 monorepo 技术选型

权重对应首版实际工作量：React 实例复用 30%，机器输出 25%，视觉控制 15%，静态构建与本地开发 15%，FE/BE 长期维护 15%。5 分表示已有同栈能力且只需薄适配，3 分表示要维护插件或边界，1 分表示要另建一套渲染链。所有候选都需要 Foundry 自己拥有的 registry 编译器。表中的“演示”指真实组件和交互控件；任意代码在线编译器是额外功能。开发速度评分考虑工具链环节，未经同机跑分。

| 方案 | React / 30 | llms、raw、registry / 25 | 视觉 / 15 | 静态与开发 / 15 | 跨层维护 / 15 | 加权 / 5 |
| --- | --- | --- | --- | --- | --- | --- |
| **Fumadocs Core + Next.js/MDX** | **5** 同 React 树导入包，控件为 client component | **5** 官方 LLM helper 和 processed Markdown，适配自定义块；registry 自建 | **5** headless page tree、搜索与自有 shell 可组合 | **4** 静态导出可行；需预枚举路由和生成搜索数据 | **4** 同栈维护 FE，技术指南和 OpenAPI 可共存；要维护服务端/客户端边界 | **4.70** |
| **Astro Starlight** | **4** MDX 导入 React，交互区配置 React integration 和 island hydration | **4** 社区方案或静态 endpoint，需验证 JSX 投影与 schema 输出 | **4** CSS 与布局 override 充分，多处替换后需跟踪升级 | **5** 默认静态、Vite 开发、按岛加载 | **5** 文章与后端指南维护成本低；跨 island 的主题与状态需显式协调 | **4.30** |
| **VitePress** | **2** Markdown 编译为 Vue SFC；React 需 wrapper 或独立 demo | **3** content loader/build hook 可导出文件，Vue 组件语义需转换 | **4** 可换 theme，自有 React shell 要跨运行时 | **5** Vite + 静态生成直接 | **3** 适合内容型站；首波 React 会长期维护两种组件上下文 | **3.15** |
| **自建 Vite + React + MDX** | **5** 编译 JSX 后直接运行示例 | **2** 自建文档 AST 投影、索引、格式与路径约定 | **5** 完全控制 | **3** 开发链短，但 HTML 预渲染、搜寻索引、版本深链需实现 | **2** 无下游框架耦合，导航、无障碍和内容插件都要自养 | **3.50** |

依据：Fumadocs 官方有 Next 集成的逐页、索引与全文输出，MDX 组件需要有意义的 Markdown 形式。静态模式要选静态搜索、固定后缀 URL；基于请求头的 Markdown 协商和服务端 AI 接口需要运行时。Astro 文档说明交互 island 的加载方式，Starlight 官方目录区分自有与社区插件；VitePress 的 Markdown → Vue 模型和构建期数据加载均有官方说明。自建方案只从 MDX 与 Vite 集成开始。[Fumadocs LLM integration](https://www.fumadocs.dev/docs/next/integrations/llms) · [Fumadocs static build](https://www.fumadocs.dev/docs/next/deploying/static) · [React islands](https://docs.astro.build/en/guides/framework-components/) · [Starlight integrations](https://starlight.astro.build/resources/plugins/) · [VitePress Vue](https://vitepress.dev/guide/using-vue) · [VitePress data loading](https://vitepress.dev/guide/data-loading) · [MDX + Vite](https://mdxjs.com/getting-started/)

**首选 Fumadocs + Next.js 静态版。** 决定性需求是演示、站壳和测试消费同一份 React 包，且自定义 MDX 能投影成干净 Markdown。使用 `output: 'export'`，为 release 与 slug 枚举 `generateStaticParams`，全文搜索在浏览器读静态索引，示例的 client wrapper 下沉到交互边界。保留 Fumadocs 的导航与内容能力，自定义 token、shell、页面模板和详情检查器。Fumadocs 的 Vite 系集成（如 TanStack Start）也是后续可试的宿主，切换只需替换站点适配；当维护重心明显转向文章与多语言后端指南时，可用同一份目录和 fixture 在 Starlight 复评。[Next static exports](https://nextjs.org/docs/app/guides/static-exports) · [Fumadocs TanStack Start](https://www.fumadocs.dev/docs/tanstack-start/integrations/llms)

### 4.1 仓库边界与命令

```text
ob-foundry/
├── apps/docs/                       Next、Fumadocs、页面和交互宿主
├── packages/frontend/
│   ├── tokens/                      DTCG inputs、modes、生成 CSS 与 Tailwind adapter
│   ├── ui/                          React 通用控件、公开 exports、.d.ts
│   └── workspace/                   面板布局与工作区 primitive，依赖 ui、tokens
├── packages/backend/                Wave 2+：go/、python/、ts/、rust/ 的原生包
├── catalog/                         item 描述、owner、作者约束、provenance
├── schemas/                         registry index/item、项目 DTCG profile
├── content/                         guides、adr、recipes、rfc、组件说明源文档
├── examples/                        按 item id 的实际入口、场景与消费 fixture
├── skills/ob-foundry/SKILL.md        可随下游模板交付的发现入口
├── tooling/{catalog,lint,cli}/       框架无关的编译器、规则及可选薄 CLI
├── pnpm-workspace.yaml              JS/TS workspace 及 docs、示例与工具 glob
├── pnpm-lock.yaml                   固定工具与 JS 包解析结果
└── turbo.json                       构建图、缓存输入与生成物
```

JS 包使用 `workspace:*` 等显式内部依赖，发布时转换为可安装版本；React 由 UI/工作区声明为 peer，消费 fixture 验证没有第二份 React。pnpm globs 仅选择有 JS manifest 的目录，如 `apps/*`、`packages/frontend/*`、`tooling/*` 及 TS 示例。后端独立使用 go.mod、pyproject、Cargo.toml；由 CI 变更路径矩阵调用语言原生任务，发布 registry 的 job 汇总导出契约。若未来 TS 后端加入 workspace，显式加入其 glob。[pnpm workspace protocol](https://pnpm.io/workspaces) · [Turbo 任务依赖及 outputs](https://turborepo.dev/docs/crafting-your-repository/configuring-tasks)

| 根命令（拟定） | 工作与产物 | 必须声明的依赖 |
| --- | --- | --- |
| `pnpm dev:docs` | 启动 Fumadocs 开发服务与契约生成 watch，变更 fixture 触发 demo/源码同步刷新 | 初次先生成 tokens、包 declarations、catalog |
| `pnpm build` | `turbo run build` 依赖 `^build`，依次产出 tokens → ui → workspace 的 `dist/**` 以及工具程序 | 源码、工具链和 lockfile |
| `pnpm lint`、`pnpm test` | TS/Stylelint、schema 与 alias 图、组件交互、安装边界、打包后消费测试 | 运行需要的包构建和示例输入 |
| `pnpm registry:build` | 读取包出口、types、catalog 描述、示例与 token 引用；写一个独立 release staging 目录 | 依赖包构建与后端契约导出。环境参数如 release、canonical origin 参与缓存键 |
| `pnpm docs:build` | 将 staging 提供给静态页面、raw 与 llms 生成，输出 `apps/docs/out/**` 和同源机器文件 | 依赖 registry、content、skills；声明跨包输入，避免旧缓存覆盖 |
| `pnpm verify:release` | 从最终产物启动普通静态 HTTP 服务，跑链接/媒体类型/包消费/浏览器/代理冒烟；产出摘要清单 | 依赖 docs 输出与待发布包 tarball，禁用部署阶段缓存写回 |

任务名可映射到具体 workspace script；将 docs 包的站点构建命名为 `docs:build`，与库的 `build` 分开，避免“docs → registry → 全仓 build → docs”环。缓存仅命中完整输入及明确 outputs；CI 无缓存双构建检验可复现性。

### 4.2 单一事实源与发布事务

“单一”指每条事实有唯一所有者。没有一个内容文件能同时作为 TS 编译器、设计师和后端性能测试的权威。

| 事实与 owner | 权威输入 | 自动投影与反向校验 |
| --- | --- | --- |
| npm 包版本、入口、props、类型默认值 | package.json exports、公开 declarations、受测的 defaults/variant 声明；FE owner | TS Compiler API 提取签名，运行时默认值从共享定义读取；比较文档表与 registry，实际从 pack 安装并 typecheck。无法静态得出默认值时明确标记。 |
| 视觉与 token 依赖 | DTCG、组件 recipe 和受控样式；design-system owner | 生成 CSS/Tailwind/DTCG/可视化，静态分析组件直接引用，再沿别名计算闭包。构建输出区分直接和传递依赖。 |
| 行为、使用边界、来源与叙述 | catalog manifest 及指南 MD(X)；条目 owner | 同一约束渲染 HTML、raw、JSON 和 llms，引用来源去重。人工审核可用性和出处；CI 检查完整性、commit 格式与链接。 |
| 可运行示例 | fixture 文件、依赖清单及测试；package owner | showcase 通过公开包 import，代码块从同一文件读取；对比 registry 的 code 字节与入口源码，在独立目录运行示例。 |
| 后端行为与测量 | 原生 API、OpenAPI/JSON Schema、可重跑 bench 与原始数据；BE owner | 生成接口页面与 registry 引用，校验 schema 及示例；无测量或缺测试条件的性能注释只可作为待验证假设。 |

**PR 构建顺序**

1. 固定工具链、locale、排序与 release，冻结 lockfile。分层依赖检查拒绝前端倒向 docs、包读取 demo 私有文件或引入来源仓库路径。读源 provenance 由抽取评审形成，不写回源仓。
2. 解析四种 token context，校验后生成 DTCG/CSS 和变量许可集。构建库与 declarations，抽取类型和变体。每个 item 必须有唯一 ID、真实导出、owner、示例及一份原始文档。
3. 在内存中联结描述、代码和 fixture，形成一次 release model。用相同 model 将控件参数转成 HTML 表、JSON 和 Markdown；给每种自定义 MDX 节点注册纯文本投影（`<Demo>` → 示例+预期，`<Props>` → 签名表）。遇到未注册节点让构建失败。[Fumadocs Remark LLMs](https://www.fumadocs.dev/docs/headless/mdx/remark-llms)
4. 从同一份 raw 文本按导航顺序拼接 full，从同一导航生成短索引；逐个 fetch 所有 raw/JSON/token/示例。校验链接目标、UTF-8、MIME、JSON Schema、无残留 MDX 和 index 摘要，未知 id 返回 404。静态托管显式配置 `.md`、`.txt`、schema MIME 与 404，禁止这些路径 fallback 到 HTML。
5. 对已打包的发布候选运行消费 fixture，检查 playwright 键盘流、视觉主题矩阵和对比；将人页示例哈希、raw 代码及 registry 示例与 fixture 对齐。注入一次同名 id、改名的导出、悬空 token、丢失的示例和失效 schema，确定各自会阻断 release。
6. 同一提交从干净输入重建两次，逐字节比较机器输出与规范化文件清单（时间戳、机器绝对路径不得进入）。若有提交到 Git 的生成基线，另检验重生后的 diff。随 release 记录源 SHA、内容摘要和包完整性。测试通过且精确版本的包可安装后，将已验证快照一次发布，并原子更新根入口。失败保留旧根入口；重试复用等摘要快照，冲突摘要拒绝覆盖；回滚根入口指向前一个可用 release。

该流程保证可计算事实在同一 release 内一致。说明文字的语义正确性、性能代表性和来源授权仍由 owner 在评审中确认。历史版本的链接使用原 release 基址，根别名与快照使用短缓存和长 immutable 缓存分别处理。

## 5. v0.1 交付及验收

下表是发布门槛。当前任务交付蓝图，产品实现由后续里程碑完成。首版以 **4 个公开 FE 条目** 为验收范围：Button、StatusBadge、WorkspaceShell、SplitPane；名称可在抽取审计后通过 ADR 映射到等价实际构件。每个条目必须说明来源；至少一个经审计且确实源自 `rule-studio` 的工作区 primitive 完成端到端采用验证。没有合适来源时，owner 应记录差距并调整里程碑，不能用原创条目标为抽取完成。

| 门槛 | 交付结果 | 可复验的通过条件 |
| --- | --- | --- |
| **M0 · 可重建骨架** | 工作区、包边界、工具版本、根脚本、发布目录和 ADR-001（选择框架） | clean checkout 下 frozen install、build、lint、test 成功；缓存空时成功，第二次能复用，改 token 后下游 docs 确实失效。 |
| **M1 · 视觉契约** | tokens 包、暗/亮 × 两密度、CSS、Tailwind adapter、样张和 lint | 四种上下文全部解析，所需文字/控件对比全过；新增硬编码 CSS、TSX 或 Tailwind utilities 的负例均失败。 |
| **M2 · Wave 1 FE** | ui/workspace 两个独立入口及 4 个条目；来源、变体、最小可运行例、消费 fixture | 至少一个抽取项具有真实 commit/path/rights；每例仅从打包后公开入口导入。分栏可键盘调节且有上下限，按钮有可见焦点，状态文本可访问；与业务实体、路由、私有服务零耦合。 |
| **M3 · 人读站** | 静态站采用自身 shell/控件，四个条目均有 playground、适用状态矩阵与使用边界；token visualizer、2 篇 ADR、安装和旧调用迁移 recipe | 宽窗三栏、窄窗折叠；键盘打开搜索与检查器、关闭返回原焦点。两主题两密度可比较；无 JS 仍读到完整指南、示例和机器链接。 |
| **M4 · 机读发布** | 当前版和版本化 raw、llms 两文件、索引/详情/schema、全量 DTCG、技能与来源记录 | 全部公开条目出现在 index，详情与 raw 一对一可取，URL 不跨版，JSON/MIME 正确，负例和 404 测试通过。用一个未发布的 BE 测试 fixture 验证 backend 分支，不将其投放可用目录。 |
| **M5 · 消费与发现** | 一个全新的消费仓 fixture、已分发/注册的 skill、冻结得分清单和原始访问记录 | 只给任务“显示通过状态，支持亮暗主题”和已配置仓库。代理按 skill → index → 详情 → raw → 示例完成实现，不抓 HTML；导入公开 API、精确包版本、可访问文本、无新颜色/硬编码间距、类型与测试全部过。再用不存在 id 和不匹配包版本验证给出可执行的缺口信息。 |

**演练发布**：用静态服务器装载产物，先锁 0.1.0 跑 M5，模拟发布下一快照、切回原快照，再重跑相同的 0.1.0 消费用例。留存 lockfile、源 SHA、所有产物摘要、浏览器用例结果和代理读取的 URL 清单。CI 可重复执行协议回放；另用真实编码代理做一次无提示的发现试验，记录模型和宿主版本。这样能区别“端点可下载”和“团队成员或代理实际能完成采用”两项发布条件。

**本次蓝图复核。** 从本文代码块提取的三个 schema 均通过 Draft 2020-12 元模式校验。token 示例、React 条目、派生的 backend library 和索引样本通过相应 schema。六个反例分别触发错误单位、layer 不符、缺抽取出处、缺稳定版兼容说明、缺废弃迁移信息和错误摘要。31 个公开引用在核查时均返回 HTTP 200。框架评分、下游采用、产品站点和性能指标的实测安排在上述里程碑。
