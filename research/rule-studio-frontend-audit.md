# Rule Studio 前端抽取审计

**架构决策**　Wave 1 优先发布语义色与表面层级、紧凑控件、可调整分栏和 IME 键盘处理。下一批再处理活动栏与侧栏、对话输入、只读差异视图，以及浏览器端 HTTP/SSE。首个验收场景建议用与审核无关的构建日志工作台：左侧选项目，中间看日志，右侧看文件差异。该场景能同时检验密度、键盘操作和包依赖边界。

| 决策点 | 源码证据 | 对抽取的影响 |
|---|---|---|
| 视觉风格已经存在，语义 token 层尚缺 | `frontend/src/index.css` 69 行；`frontend/src/**/*.tsx` 内 `#fafafa` 出现 145 次 | 先为真实界面角色命名，再替换组件内重复的明暗类 |
| 独立性最高的工作台部件 | `frontend/src/components/common/ResizableSplit.tsx` 468 行，仅直接导入 React，含键盘、指针、持久化和窄屏处理 | 优先验证双侧宽度和焦点，剥离源产品的存储键与提示文案 |
| 聊天与任务是两种流契约 | `frontend/src/api/client.ts` 的 `streamMessage`，`frontend/src/api/rsiClient.ts` 的 `subscribeTaskEvents` | 共享字节解码与分帧；POST 的完成协议、GET 的游标与重连策略各自适配 |
| 代码量最大的文件常含最重的业务 | `frontend/src/api/presetMocks.ts` 2,837 行；`frontend/src/components/presets/CleaningDryRunModal.tsx` 2,010 行 | 留下预设、任务和回流领域模型。将 overlay、进度条、错误卡等片段作为独立设计依据 |

## 1. 来源、覆盖范围与前后端边界

审计日期为 **2026-12-01（Asia/Tokyo）**。源仓库 `/Users/jecosine/Projects/jws/rule-studio`，HEAD 为 **`4cc384c3bdbd09a3a50268adf81ba23f53aac93e`**。源工作树在核对时无已报告的跟踪或未跟踪变更。本文中带 `frontend/`、`backend/`、`docs/` 的路径均相对该源仓库。用 Git 文件清单核对覆盖，用物理换行数（同 `wc -l`，含注释、空行）核对体量。样式计数为源码字面量次数，不代表运行频率或 DOM 元素数。

```text
rule-studio/
├── .git/                  版本元数据
├── .gitignore
├── AGENTS.md              工程约束及三栏布局、状态色设计意图
├── Makefile               本地服务、端口、构建与后端测试
├── README.md
├── frontend/              index.html、src/、构建配置、npm 清单与锁
├── backend/               app/、tests/、pyproject.toml、uv.lock 等
├── docs/                  PHASE1_RSI_CONTRACT.md、proposals/
├── exports/               跟踪 .gitkeep，业务导出落点
└── skills/                rule-studio-optimization/SKILL.md
```

`frontend/` 共 **77 个跟踪文件**。其中 `frontend/src/` 有 **69 文件、47,633 LOC**，含 `components/` 51 文件、`api/` 7 文件（其中 5 个开发 mock 共 7,218 LOC）、`utils/` 5 文件，另有根部 6 个文件。其余 8 项为 `.gitignore`、HTML 与构建/锁文件。实际目录还可见 `dist/`、`node_modules/`、`tsconfig.tsbuildinfo`，均未计入抽取库存。仅做静态检查，包括只读解析 TypeScript 声明、读取锁文件和 Tailwind 默认值；未安装依赖、启动源服务、运行构建或测试。

| 所有权 | 实际位置与契约例子 | Wave 边界 |
|---|---|---|
| 前端表现与浏览器能力 | `frontend/src/main.tsx` → `App.tsx` → rail / workspace / inspector；`components/`、`utils/`、CSS、Vite 配置 | 可抽取纯视图、交互和无领域浏览器客户端；入口、路由、数据加载、操作权限留给消费应用 |
| 跨进程契约：文档 | `docs/PHASE1_RSI_CONTRACT.md`（172 LOC）记录回流状态、请求/返回、SSE、差异预览等；`docs/proposals/` 记录运行时、凭据、聊天和预设的设计 | 用作解释数据语义的历史依据，按当前实现核对；仓库没有单独发布的 shared 包或前端 schema 生成步骤 |
| 跨进程契约：生产端 ↔ 消费端 | `backend/app/main.py:187` 的 `/api/v1`、`main.py:532` 的任务事件、`backend/app/acp_router.py:1019` 的聊天 POST；`backend/app/models.py` 有请求模型。浏览器端在 `frontend/src/types.ts:305` 的 `ChatMessage`、`types.ts:628` 的 `CleaningStatus`、`rsiTypes.ts:140` 的 `TaskEvent`、`api/client.ts:550` 的 `StreamEvent` 手写映射 | 共享的是传输语义。类型断言、宽松的 normalize 和开发 mock 不构成运行时校验；通用 UI 只接收展示模型，业务 DTO 留在适配器 |
| 后端 Wave 2 书签 | `backend/app/task_runner.py`、`tasks.py`（调度与状态）；`agent_executor.py`、`acp_client.py`、`codex_provider.py`（执行与提供方）；`db.py`、`credentials.py`、`redaction.py`（存储与凭据）；`cleaning_engine.py`、`sandbox.py`、`writeback.py`（领域执行） | Wave 1 的依赖图到浏览器传输接口截止；不引入 Python 模块、模型执行、凭据存储、业务清洗或文件写回 |

## 2. 工程基线

| 层 | 声明范围 → 锁定版本 | 证据及实际行为 |
|---|---|---|
| 运行时 | React `^18.3.1 → 18.3.1`、React DOM 同版、`lucide-react ^0.468.0 → 0.468.0` | `frontend/package.json`（26 LOC）只有这三项运行依赖；`frontend/src/main.tsx` 的 `createRoot`、`StrictMode`、`AgentRuntimeProvider` 包住 App |
| 编译与开发服务 | Vite `^6.0.5 → 6.4.6`、`@vitejs/plugin-react ^4.3.4 → 4.7.0`、TypeScript `^5.6.3 → 5.9.3` | 私有 ESM 包 0.1.0；`frontend/vite.config.ts`（29 LOC）开发监听 `127.0.0.1:5173`、strictPort，dev/preview 均将 `/api` 代理到 `VITE_API_TARGET` 或 `http://127.0.0.1:18870` |
| 类型系统 | `@types/react ^18.3.12 → 18.3.31`、`@types/react-dom ^18.3.1 → 18.3.7` | `frontend/tsconfig.json`（20 LOC）：ES2020 + DOM/DOM.Iterable、ESNext、bundler resolution、react-jsx、noEmit、isolatedModules、strict、noUnusedLocals/Parameters、noFallthroughCasesInSwitch、skipLibCheck；include 为 src |
| 样式 | Tailwind CSS `^3.4.17 → 3.4.19`、PostCSS `^8.4.49 → 8.5.33`、Autoprefixer `^10.4.20 → 10.7.0` | `frontend/postcss.config.js`（6 LOC），`frontend/tailwind.config.js`（30 LOC）只扩展字体，`darkMode: 'class'`、`plugins: []`。图标来自 Lucide，动画来自 CSS utility；无 Radix、shadcn 组件目录、Headless UI 或独立动效库 |
| 状态与导航 | React hooks + Context，原生浏览器 API | `App.tsx` 管页面与请求状态；`UiPreferencesProvider` 负责本地与远端偏好，`AgentRuntimeProvider` 负责 profile；`utils/urlState.ts` 解析历史/规范路径，App 订阅 popstate。未见路由库、Redux/Zustand、TanStack Query 等依赖 |
| 数据 | 原生 fetch、AbortController、ReadableStream reader、TextDecoder | 两套 REST wrapper 与手工 SSE 解码；任务详情用 Map 和 rAF 合并事件，列表轮询。未见 Axios、原生 EventSource 调用或 WebSocket 客户端 |
| 包管理与质量门槛 | npm、`frontend/package-lock.json`（2,778 LOC，lockfileVersion 3） | `Makefile` 使用 npm install；清单有 dev/build/preview，build 为 `tsc -b && vite build`。根 `make test` 跑后端 pytest 和前端 build；未发现跟踪的前端测试套件、ESLint、Prettier 或相应脚本。data-testid 为潜在测试入口 |

## 3. 视觉证据与精密工具界面对标

Zeron 官方演示将项目和会话导航、工具执行过程、变更文件与逐行 diff 放在同一工作区，并提供浅深主题和快捷命令。Rule Studio 最接近它的部分是选中对象后可以在原位置读上下文、查看差异和继续操作。以下色值与测量均取自 Rule Studio；Zeron 仅作交互与信息层次对照。[Zeron 官方工作台演示](https://zeron.sh/)

| 角色 | 实测取值与定位 | Foundry 处理 |
|---|---|---|
| 画布、工具栏、侧栏、面板 | `frontend/index.html:8` 画布 `#fafafa / #0c0c0e`；`App.tsx:1357` 标题栏与 `ActivityRail.tsx:59` 的 rail 为 `#f4f4f5 / #111114`；`ExplorerSidebar.tsx:97` 为 `#fafafa / #141417`；`ChatWorkspace.tsx:238` 内容面为 white / `#0c0c0e` | 按 canvas、chrome、sidebar、panel、overlay 分配别名。相同亮度可以指向同一原色，角色独立调节 |
| 边线与文字 | `index.css:15–21` 全局星号边线 `#e5e7eb / #27272a`；常见 `border-zinc-200 / dark:border-zinc-800` 为 `#e4e4e7 / #27272a`。正文常用 zinc-900/100、次要 500/400、分隔 200/800，细线 `border-r/b/t` 为 1px；`RefluxTable.tsx:135` 的 sticky 表头与行分隔 | 分出 text.primary/muted、border.subtle/default/focus。实际 zinc 50→950 为 `#fafafa #f4f4f5 #e4e4e7 #d4d4d8 #a1a1aa #71717a #52525b #3f3f46 #27272a #18181b #09090b` |
| 状态色 | `index.css:64–69` 中 valid 为 `#047857 / #6ee7b7`，excluded 为 `#b91c1c / #fca5a5`，needs_verification 为 `#a16207 / #fcd34d`。组件另用 emerald/red/amber 与部分 rose/slate utility；diff 以符号及颜色共同编码 | 定义 success/danger/warning 的前景、底色和边线；diff.add/remove 单列。业务把 valid、改坏或待核映射到角色 |
| CSS 自定义属性与根样式 | 在作者编写的 `frontend/src/`、HTML 与 Tailwind 配置中未找到 CSS 自定义属性声明或 `var(--…)` 使用。Tailwind 生成物中的 `--tw-*` 属框架内部。仅 `.rsi-button`、`.rsi-pill` 有少量复合规则，边线混 currentColor 18%、hover 7%、disabled opacity .45；select option 用 Canvas/CanvasText | `--ob-surface-canvas`、`--ob-fg-muted`、`--ob-border-subtle` 等为**拟议**变量。根 `html,body,#root` 的 100% 高和 overflow:hidden 改成消费应用布局样式 |
| 字体与数字 | Tailwind sans 依次为 -apple-system、BlinkMacSystemFont、PingFang SC、Hiragino Sans GB、Microsoft YaHei、Inter、system-ui、sans-serif；mono 为 JetBrains Mono、SF Mono、Menlo、Monaco、Consolas、monospace。依赖本机 fallback。`SimpleMarkdown.tsx:743` 定义 sm/xs/compact 三档；元数据多 10/11px，正文多 12/14px。TSX 中 `font-mono` 336 次，`tabular-nums` 0 次 | 区分正文、表格、元信息、代码四类，给时间、百分比和序号加等宽数字。中文、长 ID、窄屏放大时分别验证 |
| 密度、圆角、图标 | 36px 标题栏、70px rail、48px 聊天 header、44px 表分页栏；rail 的 18px icon、1.75 描边、10px 标签，常见 gap-1.5 / gap-2 为 6/8px。圆角默认/md/lg/xl/full 为 4/6/8/12px/胶囊；`.rsi-pill` 实为 6px 圆角 | 先采用实际 4/6/8px 空隙与紧凑字号；分开图标尺寸、图标按钮点击区与控件高度。把聊天正文密度和表格密度作为独立选项 |
| 高度、阴影、遮罩 | `RewindConfirmModal.tsx:51–56` 用黑色 40%、1px backdrop blur、z-50 与 shadow-2xl；`PresetDetailDrawer.tsx:109–114` 黑色 30%、z-[60]、580px 上限，嵌套层传 z-[70]。菜单 shadow-xl，rail 选中 shadow-sm；2xl 默认 `0 25px 50px -12px rgb(0 0 0 / .25)` | 把分隔线与浮层 elevation 分开，统一 focus/overlay 层次。源码写了 `shadow-2xs` 40 次、`rounded-xs` 2 次；在锁定的 Tailwind 3 默认表和本项目扩展中均无对应项 |
| 明暗主题与滚动 | `App.tsx:58,226–231` 初始 false，切换 documentElement.dark，未发现随系统或持久化的主题逻辑。`index.css:25–48` 的 WebKit 滚动条 6px，透明轨道、9999px 圆角；thumb 亮 rgba(161,161,170,.35)，暗 rgba(82,82,91,.5)，hover 分别 rgba(113,113,122,.55/.75) | 组件读取作用域变量；将根主题、系统设置、持久化交给可选适配器。局部暗色预览不应改变整份文档 |
| 动效 | TSX 里 `transition-colors` 173 次、`animate-spin` 103 次、`animate-pulse` 2 次。Tailwind 3 默认 transition 为 150ms、cubic-bezier(.4,0,.2,1)；分栏热区 duration-100，dry run 进度 duration-300。未见自有 motion token 或 reduced-motion 分支 | 提取 hover、分隔线、进度三档；用文字保留加载状态以支持减少动效 |

**优先修正的漂移。** 单看 TSX，`#0c0c0e` 有 55 处、`#111114` 有 24 处、`#141417` 有 16 处、`#111113` 有 9 处；另有 `CleaningPresetsView.tsx:945` 的 `#f6f6f7 / #0d0d10`。同一份源码中 `text-[11px]` 466 次、`text-[10px]` 290 次、`text-[9px]` 5 次。先把表头、侧栏、状态标签做成参考样板，在浅深两种背景验证可读性，并为选中、键盘聚焦、禁用分别定色。将来文档站的字号和阅读列宽可独立于工作台。

## 4. 四级抽取库存

以下先按**候选部件**列出跨文件重复实现，再按**源文件**分配唯一归属。这样可以区分「取 41 行呈现层」与「移植整张页面」。P0 是首批可验证资产，P1 是有明确使用方但须适配的资产，P2 是延后判断。Excluded 栏统一标 P2／排除，只表示本轮评审次序，整件始终保留在源产品。耦合 None/Low/Medium/High 分别表示无领域约束、只有宿主约定、需要 DTO/配置适配、与领域流程或后端端点交织。

### 嵌入式原语与欠缺能力

以下行号写法相对 `frontend/src/`，行号范围包含两端，LOC 是所指片段或明确注明的容器体量。React 视图类名依赖 Tailwind 3；“无”指没有额外第三方运行库。

| 部件与现状 | 源位置 / 可借用规模 | 依赖、耦合 → 建议动作 | 优先 |
|---|---|---|---|
| Button / IconButton / Badge / Tag | `index.css:51–69`，19 行；`components/reflux/formatters.tsx:88–124` 的 CleaningBadge / ChangeTypeBadge，37 行；`components/ActivityRail.tsx` 的徽标/点 | CSS、React、Lucide。Medium，分离 data-status、决定态、图标与 label，统一 intent/size/disabled/focus；保留有意义文本 | P0 |
| Input / Select / Checkbox / Textarea | `components/reflux/RefluxFilterBar.tsx:99–169` 的搜索和选择块，约 71 行；`components/reflux/RefluxTable.tsx:135–151` 的整页勾选；`components/common/ChatComposer.tsx:119–138` 的输入 | React、Lucide、DOM。Medium，由调用者传值、选项、校验和文案；保留原生控件的 label、有效禁用与半选状态 | P0 |
| 语义表格、空态、加载态、分页 | `components/reflux/RefluxTable.tsx:135–172,434–496`；`components/tasks/TaskPanel.tsx:332–349`；源 TSX 有 13 个原生 table 起始标签 | React、Lucide。Medium，先交付 table/header/cell、loading/empty slot，分页参数与行选择模型放 workspace；领域操作留调用者 | P0 表与状态；P1 分页 |
| SafeImage / 按字节显示 / 下载 | `components/reflux/formatters.tsx:126–150,226–231,327–336`（25/6/10 行） | 图片 React/Lucide，其他为浏览器 API/纯函数。None，按 src 重置失败、lazy；下载用 Blob URL 并延迟 revoke，宿主传 filename | P0 图片；P2 工具 |
| Tabs / segmented controls | `components/rules/RulesWorkspace.tsx:180–225` 附近的规则子标签；`components/SettingsView.tsx:395` 附近的子导航 | React、Lucide，Medium。共同部分为选中项、点、紧凑标签。区分会导航的链接与局部 tabs，键盘 roving focus/aria-selected 应随 tabs 一起实现 | P1 |
| Dialog / Drawer / Popover / Tooltip | `components/common/RewindConfirmModal.tsx:34–70` 的 dismiss 与层壳；`components/presets/PresetDetailDrawer.tsx:107–121` 的遮罩抽屉；`components/runtime/AgentChatHeaderControls.tsx:91–103,200–203,290–292` 的外点检测与锚定菜单；rail 和 resize handle 的原生 title | React、Lucide、DOM，High（宿主）/Low（壳）。抽 focus 进入/陷获/还原、Escape 优先级、嵌套层与可访问名称。tooltip 只有浏览器 title 等用例，未发现可移植 tooltip 组件 | P1 |
| Toast / Banner / status | `App.tsx:119–126,1368–1383`，约 24 行单条通知与 4.5s 定时器；`App.tsx:1396` 附近的离线重试，`components/reflux/RefluxTable.tsx:434` 的状态页脚 | React、Lucide、timer。Medium，同文案定时器可提前清除后来的消息，须以 ID 管理、卸载清理和 live region 播报；页脚交给宿主。未见独立全局 status bar | P1 |
| Progress / ErrorCard / Disclosure | `components/tasks/TaskDetailDrawer.tsx:1068–1077` 有 progressbar；`components/tasks/TaskErrorCard.tsx:245` 起，文件 665 行；`components/ChatWorkspace.tsx:88–122` 的 CollapsibleToolTrace，35 行 | React、Lucide，High。只暴露标题、value、细节和 action slot。重试、重新登录、任务走向及错误到行动的映射留适配器 | P1 |
| Code / JSON / Diff | `components/common/SimpleMarkdown.tsx` 的 renderBlocks（865–1086）；`components/reflux/RefluxDetailDrawer.tsx:403–434` 的 pre + JSON.stringify/复制；`components/presets/PresetDraftDiffPanel.tsx:148–188` 的 UnifiedDiffBlock，41 行 | React、浏览器 clipboard，部分宿主用 Lucide。Low（行展示），High（资产加载）。先交付只读行与滚动，JSON 很大时延后字符串化；源中未见 Monaco/CodeMirror 或通用语法高亮 | P1 |
| 分栏热区 / 热键 / 复制 | `components/common/ResizableSplit.tsx:56–96` 的 ResizeHandle，41 行；`utils/ime.ts:8–36` 和 `components/common/ChatComposer.tsx:55–103`；`components/AgentHandoffBar.tsx:30–35` 的复制 | React、DOM，Low。保留方向键、Home/End、Shift 和重置；复制 await 成功再反馈，区分剪贴板不可用与复制成功 | P0 分栏/IME；P1 快捷交互 |
| Command palette / 通用快捷键注册 / 虚拟列表 / ErrorBoundary | `components/common/` 只有下列五个文件；`main.tsx:7–13` 为 StrictMode + provider；`components/tasks/TaskDetailDrawer.tsx:79` 限制展开数 | 已有局部快捷键、分页与分组合并。未找到上述四项独立实现，0 可直接移植 LOC；没有独立的 theme、clipboard 或 resize hook 包 | P2 缺口，须有消费用例再建 |

### 逐文件清单的读法

下列路径均为完整仓库相对路径。LOC 为整文件；符号列包含关键导出以及有复用价值的私有函数，括号内为声明起始行（可在指定 SHA 精确定位）。外依赖列按直接静态导入列出，R = React，L = lucide-react，DOM 表示 React DOM；样式依赖及通过内部模块到达的依赖另见基线及各行说明。`—` 表示无直接外部包导入。HTTP 两个文件直接用浏览器 Fetch API，`client.ts` 还经 uiPreferences 间接拉入 React，是纯客户端包必须剪断的一条依赖。

#### Tier 1 · 设计 token 与 UI 原语

以 CSS 角色、样式片段和小型交互部件为抽取单位。

| 源路径 | LOC | 关键符号（起始行） | 外依赖 | 耦合 · 优先级 | 能力与拆分界限 |
|---|---:|---|---|---|---|
| `frontend/tailwind.config.js` + `frontend/index.html` | 30 + 12 | `theme.extend.fontFamily` (7)、`body` (8) | Tailwind 3 / HTML | Low · P0 | 输出字体 fallback、画布和 selection 角色；标题、页面语言、入口脚本留应用。 |
| `frontend/src/components/common/RewindConfirmModal.tsx` | 210 | `RewindConfirmModal` (24) | R + L | High · P1 | 确认层、Esc、忙碌时禁止关闭、引用预览。取 Dialog/Confirm 壳；PresetDraftChange、RewindStrategy、fork/replay 和中文风险提示由调用方提供。 |
| `frontend/src/components/presets/PresetDetailDrawer.tsx` | 290 | `PresetDetailDrawer` (26) | R + L | High · P1 | 遮罩侧滑层、文件/版本详情和嵌套交互。Drawer 壳接收标题/正文/action；presetRef、预设加载与嵌套业务对话分开。 |
| `frontend/src/components/reflux/formatters.tsx` | 336 | `SafeImage` (126)、`CleaningBadge` (88)、`ChangeTypeBadge` (104)、`formatBytes` (226)、`triggerBrowserDownload` (327) | R + L | High · P0 | 分拆 lazy 图片与失败占位，提炼通用 Badge 和体积格式化/下载。清洗 reason/状态、阶段映射、批次标签全部保留在业务端。 |
| `frontend/src/index.css` | 69 | `.rsi-button` / `.rsi-pill` (51) | Tailwind 3 | Medium · P0 | Tailwind layers、根布局、边线与滚动条、.rsi-button/.rsi-pill。限定样式作用域，将 data-status 的 valid/excluded/needs_verification 改为语义 tone。 |

#### Tier 2 · 工作台与开发工具模式

P0/P1 针对可分离子件；右侧说明界定应留在应用的部分。

| 源路径 | LOC | 关键符号（起始行） | 外依赖 | 耦合 · 优先级 | 能力与拆分界限 |
|---|---:|---|---|---|---|
| `frontend/src/components/ActivityRail.tsx` | 138 | `ActivityRail` (22) | R + L | Medium · P1 | 窄导航、徽标数、注意点、主题入口。把 NavSection、等待任务和聊天提问转换为调用方提供的 items、accessibility label 和 footer。 |
| `frontend/src/components/AgentHandoffBar.tsx` | 131 | `AgentHandoffBar` (11) | R + L | Medium · P2 | 外部深链与复制恢复命令（compact 模式）。AgentHandoffInfo、externalThreadId 和运行时标签留适配器；壳接收受信任链接及显式 copy action。 |
| `frontend/src/components/ChatWorkspace.tsx` | 728 | `ChatWorkspace` (124)、`CollapsibleToolTrace` (88) | R + L | High · P1 | 消息、滚动、折叠工具步骤、输入与中断。只取 transcript/trace 视图，消息 DTO、提案、回退、手动回答、runtime 切换由宿主注入。 |
| `frontend/src/components/ExplorerSidebar.tsx` | 356 | `ExplorerSidebar` (75)、`QUICK_SCENARIOS` (25) | R + L | High · P1 | 上下文列表、选中态和分组。收口 list/header/empty/action slot；规则阶段、品牌总数、版本、会话与示例提示归应用。 |
| `frontend/src/components/common/AgentQuestionCard.tsx` | 914 | `AgentQuestionCard` (267)、`interventionToAgentQuestion` (94)、`DetachedAnswerBridgeNotice` (854)、`AgentWaitingQuestionBar` (877) | R + L | High · P2 | 待答卡、截止倒计时、选择/文本答复与 URL 决策。通用问答表单只认 schema 和 callback；intervention 转换、桥接消息前缀及答复协议排除。 |
| `frontend/src/components/common/ChatComposer.tsx` | 215 | `ChatComposer` (26) | R + L | Low · P1 | 受控 textarea、发送/中断、紧凑与 slot。将 useUiPreferences、send_shortcut、中文文案和全局 Escape 转为可注入/可限定作用域的策略。 |
| `frontend/src/components/common/ResizableSplit.tsx` | 468 | `ResizeHandle` (56)、`ResizableSplit` (199)、`computeEffectiveWidths` (117) | R | Low · P0 | 可选左右栏、容器观测、宽度约束、拖动、键盘和恢复。改存储 namespace、可翻译说明；纯 React，不依赖工作台 DTO。 |
| `frontend/src/components/common/SimpleMarkdown.tsx` | 1,115 | `SimpleMarkdown` (1088)、`sanitizeHref` (57)、`SCALES` (743) | R | Low · P1 | React 节点渲染围栏代码、表、嵌套列表、任务项、引用与链接，流式输入可延后表格；将 PRESET.md frontmatter 处理设为可选，剥离 Tailwind 密度样式。 |
| `frontend/src/components/presets/PresetDraftDiffPanel.tsx` | 433 | `UnifiedDiffBlock` (148)、`computeUnifiedDiffText` (32)、`computeClientFileDiffs` (107)、`PresetDraftDiffPanel` (215) | R + L | Medium · P1 | 按行识别文件头/hunk/增删；比较 before/after 文件映射。保留展示层，PresetFileDiff、修订历史与保存状态改为消费端数据；本地算法仅作预览。 |
| `frontend/src/components/reflux/RefluxDetailDrawer.tsx` | 473 | `RefluxDetailDrawer` (36) | R + L | High · P1 | 固定右侧 inspector、资产缩略图、可展开 JSON 和复制。抽 header/body/actions 与 text viewer；清洗覆盖、UUID、资产分类与 ZIP/JSONL 导出去适配器。 |
| `frontend/src/components/reflux/RefluxFilterBar.tsx` | 291 | `RefluxFilterBar` (23) | R + L | High · P1 | 搜索、分段状态、日期、更多筛选、清除条件。抽受控 filter bar 和插槽；数据源、算法判定、聚类以及 RefluxFilterParams 归应用。 |
| `frontend/src/components/reflux/RefluxStatsBar.tsx` | 454 | `RefluxStatsBar` (66)、`deltaToneClass` (59) | R + L | High · P2 | 内联统计和增减、格式切换；可分出 metric/value/delta。误报漏报定义、修订对比和指标方向由调用方解释。 |
| `frontend/src/components/reflux/RefluxTable.tsx` | 496 | `RefluxTable` (53) | R + L | High · P1 | sticky 表头、逐行/整页选择、分页、批量栏。提供 row key、列与 actions；跨筛选选中、回归套件、ZIP 上限和审核结论留应用。 |
| `frontend/src/components/reflux/ScopeDiffTable.tsx` | 525 | `ScopeDiffTable` (95)、`renderStatusChip` (81) | R + L | High · P2 | 左右变更项、复核状态、选中与过滤；将审阅结果/来源映射成通用列与标签，把字段覆写协议留在 scopes。 |
| `frontend/src/components/reflux/ScopeReviewDrawer.tsx` | 455 | `ScopeReviewDrawer` (124)、`SideColumn` (44) | R + L | High · P2 | 并排原值/新值与人工审阅框。只留 before/after slot；复核判定、溯源、保存和 UUID 归应用。 |
| `frontend/src/components/rules/RulesWorkspace.tsx` | 363 | `RulesWorkspace` (111) | R + L | High · P1 | 顶级标签、侧栏/主区/审阅栏布局。分栏取通用组件，工作区只接受 slots；current/history/chat 和 proposal 选择流程保留。 |
| `frontend/src/components/runtime/AgentChatHeaderControls.tsx` | 447 | `AgentChatHeaderControls` (73) | R + L | High · P2 | 绝对定位的 agent 菜单、分支 popover、健康点/模型选择。只取 anchored overlay；profile、分支策略、路由和权限留宿主。 |
| `frontend/src/components/runtime/ChatRuntimeElements.tsx` | 139 | `RuntimeSwitchDivider` (101)、`MessageRuntimeBadge` (122)、`computeRuntimeSwitchNotices` (36) | R + L | Medium · P2 | 聊天内标注运行时切换/消息归属；分隔与标签改收显示字符串，branch ID、profile 匹配逻辑与 DTO 留产品。 |
| `frontend/src/components/tasks/TaskDetailDrawer.tsx` | 1,631 | `TaskDetailDrawer` (224)、`AgentDeltaLogRow` (91) | R + L | High · P1 | 流式日志、展开分组、运行详情、进度与时间轴。抽行展示与事件缓冲；任务重试/干预、artifact 和自动恢复属于领域控制器。 |
| `frontend/src/components/tasks/TaskErrorCard.tsx` | 665 | `TaskErrorCard` (147)、`CODE_FALLBACK_GUIDANCE` (44) | R + L | High · P1 | 标题、错误细节、可恢复操作区。抽 ErrorCard 接受 actions；回流磁盘/网络、provider 登录、补 API key、切换 agent 与续跑的判定留应用。 |

#### Tier 3 · 前端基础设施与 hooks

把可单测的浏览器机制从请求端点、业务状态和渲染框架中分离。

| 源路径 | LOC | 关键符号（起始行） | 外依赖 | 耦合 · 优先级 | 能力与拆分界限 |
|---|---:|---|---|---|---|
| `frontend/src/api/client.ts` | 2,170 | `requestJson` (139)、`ApiError` (92)、`ChatStreamError` (102)、`streamMessage` (1960) | — | High · P1 | JSON 传输、错误明细、POST SSE。分离 HTTP 与分帧；api、normalizeProposal、normalizeAgentQuestion、会话端点及开发 mock 归应用。 |
| `frontend/src/api/rsiClient.ts` | 1,465 | `rsiFetchJson` (52)、`rsiFetchText` (85)、`RsiApiError` (41)、`subscribeTaskEvents` (1306) | — | High · P1 | 结构化错误、文本响应、GET SSE、游标恢复。rsiApi 的任务/预设/范围端点、mock ID 分支与事件终止解释归适配器。 |
| `frontend/src/components/reflux/useRefluxData.ts` | 481 | `useRefluxData` (40)、`DEFAULT_REFLUX_FILTERS` (14) | R | High · P2 | 搜索防抖 260ms、请求序号丢弃过期列表、分页选择。抽机制须独立传 loader；业务 hook、清洗摘要、套件、导出与过滤默认值排除。 |
| `frontend/src/components/runtime/RuntimeModelSelect.tsx` | 70 | `RuntimeModelSelect` (26)、`fetchModels` (17) | R | Medium · P2 | 原生 model/effort 联动，pending Map 复用相同 profile 的在途 Promise 并在 finally 删除。只取请求合并机制；模型、effort 默认值及 api.listRuntimeModels 归应用。 |
| `frontend/src/components/tasks/taskFormatters.ts` | 713 | `groupTaskEvents` (448)、`extractRunProgress` (117)、`summarizeTaskEvent` (606) | — | High · P1 | 按 seq、run、item 分组 delta/reasoning/同名工具，基于首 seq 稳定 key。抽通用事件视图投影；任务状态映射、重试与产物类型保留。 |
| `frontend/src/utils/format.ts` | 154 | `formatTimeShort` (97)、`formatTimeHms` (116)、`formatPercent` (1)、`formatProposalHeading` (133) | — | Medium · P2 | 时间字符串处理与数字格式可选取；百分比 0..1/0..100 自动猜测有歧义，应显式传单位。判定/规则标题、来源及线程状态翻译保留。 |
| `frontend/src/utils/ime.ts` | 60 | `isImeComposing` (8)、`guardImeEnter` (25)、`isMacPlatform` (31)、`formatSendShortcutDisplay` (38) | R（类型） | Low · P0 | 组合输入、legacy 229/Process、平台修饰键。核心可用 DOM 接口；拆掉 SendShortcutMode 业务导入和中文提示，保留 React 的薄适配。 |
| `frontend/src/utils/uiPreferences.tsx` | 168 | `UiPreferencesProvider` (82)、`useUiPreferences` (166)、`normalizeUiPreferences` (22) | R | Medium · P1 | localStorage 读写失败回退、服务端同步、乐观偏好。注入 storage/key、normalize、persist；send_shortcut、question_timeout、旧字段兼容留产品。 |

#### Excluded · 产品模块与工程入口

以下文件整体不进入 Foundry。即使其中含有通用交互，仍应通过上面的部件清单重新实现或按符号拆出。

| 源路径 | LOC | 关键符号（起始行） | 外依赖 | 耦合 · 优先级 | 能力与拆分界限 |
|---|---:|---|---|---|---|
| `frontend/src/App.tsx` | 1,563 | `App` (56) | R + L | High · P2／排除 | 应用装配、标题栏通知、注意事项轮询、URL、流式对话与发布。保留全局控制器；标题区 slot、toast 与主题切换分别见下表。 |
| `frontend/src/api/agentCredentialsMocks.ts` | 652 | `agentCredentialsMockStore` (293) | — | High · P2／排除 | 模拟 profile 凭据、mask、探测与路由；测试数据和状态转移属于产品。 |
| `frontend/src/api/agentQuestionsMocks.ts` | 1,542 | `agentQuestionsMockStore` (1030) | — | High · P2／排除 | 模拟提问、等待、答复与 task/thread 双通道状态；依赖应用的提问契约。 |
| `frontend/src/api/chatControlsMocks.ts` | 1,319 | `chatControlsMockStore` (630) | — | High · P2／排除 | 模拟消息流、终止/回退、dry-run profile 与产物；保留应用内 mock 开关和会话语义。 |
| `frontend/src/api/presetMocks.ts` | 2,837 | `buildDemoStagedCleaningReport` (824)、`presetMockStore` (968) | — | High · P2／排除 | 内嵌 PRESET.md、pipeline YAML、提示、预设历史和草案演示数据；不能作为通用 fixture。 |
| `frontend/src/api/taskRunsMocks.ts` | 868 | `taskRunsMockStore` (597) | — | High · P2／排除 | 模拟多次运行、工具事件突发、自动恢复与执行终态；只参考压力场景，重新生成无业务 fixture。 |
| `frontend/src/components/CurrentRulesView.tsx` | 556 | `CurrentRulesView` (37) | R + L | High · P2／排除 | 阶段与硬规则、品牌名单增删、版本跳转及发起规则对话。通用表格/代码样式在 Tier 1 另列。 |
| `frontend/src/components/FeedbackView.tsx` | 192 | `FeedbackView` (23) | R + L | High · P2／排除 | 业务反馈及诊断详情、按审核案例操作；未发现入口引用该视图，不能以保留文件推断线上使用。 |
| `frontend/src/components/ProposalReviewPane.tsx` | 863 | `ProposalReviewPane` (49)、`SuitePills` (856) | R + L | High · P2／排除 | 微调草案、回测、守护/增量套件、写回预览与发布确认；通用 inspector 与 diff 渲染可参考，发布流程整体排除。 |
| `frontend/src/components/RefluxOverviewView.tsx` | 299 | `RefluxOverviewView` (41) | R | High · P2／排除 | 组合批次、回流表、清洗差异及报告；未见生产入口导入该顶层视图，当前 scopes 自有组合。 |
| `frontend/src/components/RevisionHistoryView.tsx` | 428 | `RevisionHistoryView` (32) | R + L | High · P2／排除 | 发行历史、来源、回归结果对比、导出和回滚；版本语义和回滚回调属于审核系统。 |
| `frontend/src/components/SettingsView.tsx` | 1,490 | `SettingsView` (60) | R + L | High · P2／排除 | 连接、来源、预设、统计格式、偏好等设置页；连接探测、AppSettings 与后端保存留应用。 |
| `frontend/src/components/presets/CleaningDryRunModal.tsx` | 2,010 | `CleaningDryRunModal` (211) | R + L | High · P2／排除 | 选择样本、预设和 profile，启动 dry run、展示进度、比较结果与产物。overlay/进度可借鉴；任务生命周期留业务端。 |
| `frontend/src/components/presets/CleaningPresetsView.tsx` | 1,729 | `CleaningPresetsView` (99) | R + L | High · P2／排除 | 组织预设包、版本、草案、对比与编辑入口；依赖 rsiApi 及预设引用规则。 |
| `frontend/src/components/presets/CopyPresetModal.tsx` | 252 | `CopyPresetModal` (50)、`generatePresetIdFromName` (25) | R + L | High · P2／排除 | 复制预设、从名称生成合法 preset ID 与表单校验；仅表单/模态外观可取。 |
| `frontend/src/components/presets/DryRunProfilesSection.tsx` | 708 | `DryRunProfilesSection` (103) | R + L | High · P2／排除 | dry-run profile 表单和样本 UUID、策略映射、持久化；抽取成一般表单会泄漏运行契约。 |
| `frontend/src/components/presets/PresetDiffView.tsx` | 363 | `PresetDiffView` (90)、`summarizeStepDiff` (41) | R + L | High · P2／排除 | 比较预设版本、步骤及文件变化；管道步骤比较器和语义摘要保留。纯文本差异展示优先取 DraftDiffPanel 内的实现。 |
| `frontend/src/components/presets/PresetDraftChatDrawer.tsx` | 1,238 | `PresetDraftChatDrawer` (576)、`CollapsibleSteps` (103)、`DraftChangedCard` (176)、`DryRunResultCard` (273) | R + L | High · P2／排除 | 预设草案 agent 对话，变更卡与试运行结果组合；复用通用 transcript、工具轨迹和 diff 子件即可。 |
| `frontend/src/components/presets/PresetDraftWorkspace.tsx` | 1,705 | `PresetDraftWorkspace` (116)、`fetchDraftFilesMap` (95) | R + L | High · P2／排除 | 编排草案文件、编辑、聊天流、保存/复制及 dry run；不得将草案 API、并发状态及版本约束放入 Shell。 |
| `frontend/src/components/presets/PresetEditorPanel.tsx` | 848 | `PresetEditorPanel` (151)、`patchOverridesInYaml` (94)、`patchParamInYaml` (103) | R + L | High · P2／排除 | 表单、文件文本编辑与差异标签，直接修改管道 YAML、覆盖权限与脚本；排除规则编辑器，仅参考文件标签/textarea。 |
| `frontend/src/components/presets/PresetStageList.tsx` | 268 | `PresetStageList` (53)、`STEP_TYPE_META` (21) | R + L | High · P2／排除 | 按预设阶段种类、参数和步骤渲染流水线；数据字典与阶段语义依赖清洗预设。 |
| `frontend/src/components/reflux/CleaningReportPanel.tsx` | 615 | `CleaningReportPanel` (47) | R + L | High · P2／排除 | 清洗流水线报告、步骤和证据、批次统计及运行时信息；业务指标留应用。 |
| `frontend/src/components/reflux/RefluxHeaderBar.tsx` | 415 | `RefluxHeaderBar` (42) | R + L | High · P2／排除 | 旧总览的批次/范围、revision 控件；由 RefluxOverviewView 引用。范围选择和业务动作重叠于 scopes，避免并入 shell。 |
| `frontend/src/components/reflux/ScopeDiffToolbar.tsx` | 284 | `ScopeDiffToolbar` (44) | R + L | High · P2／排除 | 修订 diff 范围、筛选、审核与运行时选择，绑定 CleaningRevision、profile 和回调；用通用工具栏生成现有布局。 |
| `frontend/src/components/reflux/useScopeData.ts` | 451 | `useScopeData` (42) | R | High · P2／排除 | 并行读范围/修订、统计格式、差异与报告，effect 局部取消标记。缓存键和刷新依赖是范围领域模型，保留 hook。 |
| `frontend/src/components/runtime/AgentProfileSelect.tsx` | 183 | `AgentProfileSelect` (25)、`TaskRuntimeSelect` (168) | R + L | High · P2／排除 | 带 capability 限制和默认路由的 profile/任务运行时选单；原生 Select 壳可重用，策略排除。 |
| `frontend/src/components/runtime/AgentSettingsSection.tsx` | 1,639 | `AgentSettingsSection` (125)、`buildInitialPayload` (100) | R + L | High · P2／排除 | 配置 agent profile、capability、凭据、探测和路由，调用 api；产品设置不能作为 UI/客户端包的一部分。 |
| `frontend/src/components/runtime/ApiKeyCredentialPanel.tsx` | 402 | `ApiKeyCredentialPanel` (48) | R + L | High · P2／排除 | 录入、状态显示和管理 profile 密钥，依赖运行时认证策略；仅取密码输入/错误呈现外观。 |
| `frontend/src/components/scopes/ScopesWorkspace.tsx` | 1,325 | `ScopesWorkspace` (59) | R + L | High · P2／排除 | 范围导航、回流列表、legacy 模式、清洗修订/对比、试运行与发起任务的总装配。作为多栏验收参考。 |
| `frontend/src/components/tasks/LaunchTaskModal.tsx` | 421 | `LaunchTaskModal` (21) | R + L | High · P2／排除 | 将 scope、preset、profile 映射为启动任务的请求；通用对话层不能承担这些业务判断。 |
| `frontend/src/components/tasks/TaskPanel.tsx` | 528 | `TaskPanel` (48) | R + L | High · P2／排除 | 任务筛选与列表、定时刷新、发起 run、详情抽屉；TaskState 和恢复策略由产品提供。只作表格/壳的集成参考。 |
| `frontend/src/main.tsx` | 13 | `ReactDOM.createRoot` (7) | R + DOM | High · P2／排除 | createRoot 挂 App、StrictMode、AgentRuntimeProvider 并全局引入 CSS；该入口是消费应用装配。 |
| `frontend/src/rsiTypes.ts` | 1,175 | `TaskEvent` (140)、`TaskRunError` (70)、`PresetFileDiff` (635) | — | High · P2／排除 | 任务、修订、干预、预设、报告的手写接口，引用 types.ts；保留为应用 DTO，只转换通用事件和 diff 行。 |
| `frontend/src/types.ts` | 765 | `NavSection` (1)、`ChatMessage` (305)、`CleaningStatus` (628)、`UiPreferences` (9) | — | High · P2／排除 | 业务导航、聊天、审核、回流与设置的类型集合；小规模新建交互类型，避免 re-export 整个类型树。 |
| `frontend/src/utils/agentRuntimes.tsx` | 733 | `AgentRuntimeProvider` (634)、`useAgentRuntimes` (731)、`normalizeProbeError` (424) | R | High · P2／排除 | 运行时 Context、profile/routing 拉取、凭据分类、capability 和错误翻译；应用可注入显示模型。 |
| `frontend/src/utils/urlState.ts` | 330 | `readUrlState` (53)、`buildCanonicalUrl` (254)、`writeUrlState` (320) | — | High · P2／排除 | 解析/生成 scopes、tasks、rules、settings 路径、旧 query 迁移及浏览器历史；实际路径和 fallback 是业务导航契约。 |
| `frontend/src/vite-env.d.ts` | 1 | `vite/client` (1) | Vite（类型） | None · P2／排除 | Vite 客户端类型引用，无组件或运行时行为，留在工具链。 |


## 5. Wave 1 包边界与顺序

| 拟议发布单元 | 输入和导出 | 允许的依赖与消费者 |
|---|---|---|
| `@ob-foundry/tokens` | 源色阶 → surface/foreground/border/status/diff 等角色及字体、间距、半径、阴影、动效；交付 CSS variables 与同源结构化 token 表 | 无 React、DOM 副作用或源应用依赖。文档站、组件和其他框架消费同一版本 |
| `@ob-foundry/ui` | 受控 Button、IconButton、Badge、Input、Select、Checkbox、Table 基础元素、状态占位、SafeImage；第二批 Dialog/Drawer/Popover/Toast | 依赖 tokens，React 为 peer；图标可由 slot 注入。发布预编译/作用域 CSS，或明确分发 Tailwind preset 与 content 扫描入口。现有 Vite 项目只扫描自身 src |
| `@ob-foundry/workspace` | ResizableSplit、ActivityRail、Inspector、FilterBar、分页表、Transcript、ChatComposer、DiffBlock、EventList；按子路径拆重型 Markdown/日志渲染 | 依赖 ui/tokens 与 React peer。通过 props 接收 items、selectedId、renderCell、动作及布局存储适配器，消费应用装配状态与请求 |
| `@ob-foundry/client-core` | 可注入 fetch 的 request、可区分的 HTTP 错误、增量 SSE decoder、可选订阅/重连、取消和 cursor policy | 纯 TS/Web API；不依赖 React、Vite 环境变量、业务路由、runtime/profile 状态或后端包。UI 与 client-core 无直接依赖，应用在二者之间做投影 |
| 应用适配器与文档 | 将 TaskEvent/ChatMessage 转为事件行和消息，业务错误转为动作，负责端点、鉴权与本地化；文档用合成 fixture 展示 | 留在消费应用和文档站。IME 纯函数先放 workspace 的 keyboard 子路径，轻量工具跟随首个明确使用者，暂不增加独立 utils 包 |

### P0 → P1 → P2 验收顺序

| 阶段 | 具体操作 | 可判定的出口 |
|---|---|---|
| **P0 · 建立视觉和交互基准** | 将第 3 节的原色/语义双层写成单一 token 源，生成 CSS 与结构化表；用中性项目名称复现表头、表单、状态徽标、图片占位。抽 ResizeHandle、ResizableSplit 与 IME helpers，宽度 key 由 host 命名 | 在独立 React 示例里用键盘和指针调整双侧、重置、存储不可用、快速切换工作区、窄屏；核对 separator 的 aria 值与实际宽度。CJK 组合输入按 Enter 不误提交。只导入 tokens 的站点可保持正常文档滚动 |
| **P1a · 工作区组合** | 以 P0 拼成中性日志工作台，添加 rail、上下文列表、分页/选择、右侧 inspector。Overlay 统一挂载/定位与焦点管理，区分模态抽屉与常驻分栏 inspector。将 composer、diff、Markdown 拆出受控 API | 同一组件可消费两个不同实体类型；仅靠键盘可切换、提交、关闭和还原焦点。局部 Escape 不同时关闭弹层和中断发送。中英文、浅深主题、窄视口、放大字号下标签和操作可达 |
| **P1b · 独立传输与事件视图** | 从两套客户端提炼 fetch/request/error 和独立帧解析；保留 decoder → 原始 SSE frame → 业务 event 三步。GET 游标订阅和 POST 命令分别注入策略。以合成流驱动事件分组、去重、rAF 批量刷新；UI 靠订阅适配器连接 | 无 React 环境可测试 client-core。覆盖跨 chunk UTF-8、CRLF、多行 data、尾帧、坏 JSON、HTTP 结构化/非 JSON 错误、取消、重连、重复 seq 与意外 EOF；无重复提交、无卸载后回调。时间/内存以记录数、可见行数和追加批量实测 |
| **P2 · 有数据后扩展** | 按第二个消费场景评估问答卡、切换分隔、统计条、联动选择器、URL/storage adapter；量测大 diff/日志后决定虚拟化与缓存；按需设计命令面板 | 公开 API 只描述选择、事件、视图模型或用户意图。交换数据源、语言、路由仍可工作；每个新增能力至少有一个明确调用者和一个独立 fixture。Excluded 流程原样留应用 |

### 容易在抽取时丢失的行为

1. **分栏、焦点和偏好有宿主状态。** `ResizableSplit.tsx:117–197` 按中心最小宽度分配预算，极窄屏还有 140/160px 侧栏下限。拖动会临时写 body 的 cursor/userSelect，结束与卸载都要复位；现有 `rule_studio_split_width_v1:` 需改命名。若计算宽度已低于配置 min，应同步调整 ARIA 最小/最大值。偏好键为 `rule_studio_ui_preferences_v1`；`UiPreferencesProvider` 在 state updater 内计算 next 并在外层发远端写，seq 只控制 saving 标志。迁移时显式从同一快照生成写入值，处理乱序确认和服务端旧快照。
2. **两个 SSE 入口的生命周期不同。** `streamMessage` 用 POST、Accept SSE 和可选 signal，404 会降级一次普通发消息；按 event 名或 JSON type 派发，期待 done/interrupted，早 EOF 报错，finally 取消/释放 reader。自动重放这类 POST 可能重复提交。任务 GET 的 `subscribeTaskEvents` 使用 `after` 和 `Last-Event-ID`，失败重连从 1,200ms 起 ×1.8，上限 10,000ms，连接成功后重置。当前实现不加 jitter，忽略无法解析的帧，正常 EOF 即 closed，即使没见 terminal；游标可在收到 id 行时先前移。公共订阅应明确异常 EOF、重试与提交游标的时点；终止一次 run 与整个 task 完成也由适配器区分。
3. **错误和缓存不是统一模型。** `requestJson` 暴露 status/rawDetail，`rsiFetchJson` 暴露 status/code/details，`rsiFetchText` 还支持 JSON 包装的文本。`requestJson` 末尾展开 init 可覆盖之前合并的 headers；两套 JSON wrapper 均假定成功响应可读为 JSON。新客户端应覆盖 Headers 对象、204/空 body、调用者信号和结构化错误。模型选择器的 pending Map 只共享在途请求。注意概览 15s、任务列表 12s、显示时钟 1s 是页面策略，不能当作通用缓存 TTL。
4. **渲染量不等于事件量。** `TaskDetailDrawer.tsx` 以 seq 为 Map key、rAF 内排序刷新，初始展开行上限 50；`groupTaskEvents` 先正序分组再按需反转，首 seq 稳定，相同 run/item 的连续 delta 保序。可见行分组不会限制全量 Map 或排序成本。大流用重复、乱序、长文本、跨 run 和重复挂载的 fixture 测试；先测再决定窗口化。
5. **只读内容有边界。** `computeUnifiedDiffText` 以最多 5 行前瞻生成显示用 hunk，不能作为权威补丁生成器；`UnifiedDiffBlock` 可直接接收服务端文本。`SimpleMarkdown` 是 1,115 行手写解析/渲染器，支持分段、表、列表和进行中的内容；`sanitizeHref` 检查协议并用 React 节点输出。迁移时保留允许链接、危险协议过滤、转义管道、未闭合围栏/表格和长输入样本；分别验证最终文本与流式中间态。
6. **浏览器与样式副作用应可选。** 五处 clipboard 调用分布于审核抽屉、差异表、回流表与 handoff，局部实现会吞失败，不能直接把“已复制”当成功结果。样式在 narrow/overlay 下混有 absolute、overflow:hidden 和多套 z-index。P0 先保留焦点与读屏语义，P1 补足 overlay 交互，嵌入文档页时用实例作用域隔离滚动条/主题。UI 演示与 agent 可读注册表从同一份 prop 类型、token 角色和无业务 fixture 生成。

### 复核方式

在任意目录只读取源仓库即可复算，以下命令不会写入源目录。样式数字按字面匹配统计，源位置以本审计 SHA 为准。

```sh
src=/Users/jecosine/Projects/jws/rule-studio
git -C "$src" rev-parse HEAD
git -C "$src" ls-files frontend | wc -l
git -C "$src" ls-files frontend/src | wc -l
find "$src/frontend/src" -type f -exec wc -l {} + | tail -1
rg -oF '#fafafa' "$src/frontend/src" -g '*.tsx' | wc -l
rg -oF 'shadow-2xs' "$src/frontend/src" -g '*.tsx' | wc -l
rg -n -- 'var\(--|--[[:alnum:]_-]+\s*:' "$src/frontend/src" "$src/frontend/index.html" "$src/frontend/tailwind.config.js"
```

覆盖核对包括全部 69 个源文件，以及基线中的 `frontend/index.html`（12 LOC）、`frontend/package.json`、`frontend/package-lock.json`、`frontend/postcss.config.js`、`frontend/tailwind.config.js`、`frontend/tsconfig.json`、`frontend/vite.config.ts` 与 `frontend/.gitignore`（3 LOC）。文中提到的交互、网络和主题行为来自静态实现，运行时兼容性、吞吐和无障碍验收列为对应阶段的出口。
