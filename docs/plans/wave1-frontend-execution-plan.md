# Wave-1 前端执行计划（v0.1 / Wave 1a + Wave 1b backlog）

| 字段 | 值 |
|---|---|
| 状态 | Ready for dispatch（以 RFC-0001 §8 的 Recommended 为默认；D1、D5 须在 M0 结束前签字） |
| 架构权威 | [`docs/rfcs/0001-ob-foundry-ecosystem.md`](../rfcs/0001-ob-foundry-ecosystem.md)（下称 **RFC**）。本计划与 RFC 冲突时以 RFC 为准，并须先修 RFC |
| 证据 | **[A]** `research/rule-studio-frontend-audit.md`（`ac973f79ed707798810b8b6a62e72c56b5e7e0d9`）；**[Z]** `research/zeron-style-and-docs-ecosystem.md`（`2de6a7ac895fe912a169fa45c54eeedb80de4d94`） |
| 源仓锚点 | `rule-studio` @ **`4cc384c3bdbd09a3a50268adf81ba23f53aac93e`**，下文简称 **`$SRC_SHA`** |
| 读者 | OB（Stage 3 分派 Astra 6.2 并行 worker）；Stage 4 独立 Astra 6.2 验收评审 |

---

## 0. 全局规则（每个 worker 必读）

### 0.1 源仓只读访问协议（RFC I1）

唯一允许的读取方式——按固定 SHA 读对象，不依赖源仓当前 HEAD，不触碰其工作树：

```sh
SRC=/Users/jecosine/Projects/jws/rule-studio
SRC_SHA=4cc384c3bdbd09a3a50268adf81ba23f53aac93e
git -C "$SRC" show "$SRC_SHA:frontend/src/components/common/ResizableSplit.tsx"   # 读文件
git -C "$SRC" show "$SRC_SHA:frontend/src/utils/ime.ts" | sed -n '8,36p'           # 读行段
```

**禁止**：`checkout`、`switch`、`stash`、`commit`、`npm install`、运行源仓任何脚本、在源仓目录写任何文件、从源仓 import 或符号链接。抽取的代码在 ob-foundry 内**重新键入并改写**，PR 描述必须列出所参考的源行号。

### 0.2 分支与所有权

- 集成分支 `wave1a`；每个 worker 在独立 worktree/分支 `w1a/<worker-id>` 工作，PR 合入 `wave1a`。
- **每个 worker 只能修改"拥有路径"**。M0 落地 `tooling/lint/ownership/ownership.json`（worker-id → glob 列表）与 `pnpm check:ownership <worker-id>`，CI 对 `git diff --name-only origin/wave1a...HEAD` 逐文件核对，越界即失败。
- 共享入口文件（barrel `src/index.ts`、样式聚合 `src/styles.css`、根 `package.json`、`turbo.json`、`pnpm-workspace.yaml`、CI workflow）**由 M0 一次性写全**，M1–M5 worker 不得修改；确需修改时向 OB 提出，由 OB 指派单一 owner 串行处理。
- 新增依赖只能加到自己拥有的 `package.json`；`pnpm-lock.yaml` 冲突由 OB 在合并时以 `pnpm install` 重新生成解决（lockfile 不计入所有权冲突）。

### 0.3 统一工具链（M0 固定，后续不得更改）

Node **24 LTS**（`.nvmrc`）· pnpm **10.x**（`packageManager` 字段固定）· Turborepo · TypeScript 5.9 `strict` · React peer `^18.3.0 || ^19.0.0`（开发用 19）· `tsup`（ESM-only）+ `tsc --emitDeclarationOnly` · Lightning CSS（组件 CSS 打包）· Vitest + `@testing-library/react` + jsdom · Playwright（Chromium + WebKit）· `@axe-core/playwright` · ESLint flat config · Stylelint · dependency-cruiser · `publint` · `@arethetypeswrong/cli` · Changesets。精确版本由 W0 在 lockfile 中固定并写入 `content/adr/0001-docs-stack.md` 附录。

### 0.4 定义"完成"（每个 PR）

1. `pnpm check:ownership <worker-id>` 通过；
2. 本 worker 的验证命令全部 exit 0，负例全部以预期规则 ID 失败；
3. 公开 API 与 §3 冻结契约**逐字一致**（`pnpm api:check` 比对 `etc/<pkg>.api.md`，见 M0）；
4. 抽取条目的 `catalog/items/<id>.json` 含完整 provenance；`rights` 可为 `org-internal; approved-by=PENDING; ref=<PR>`，但 **M4 发布门禁拒绝任何 `PENDING`**；
5. 公开标识符、默认文案中无领域词（`ob/no-domain-terms`），无中文硬编码 UI 文案。

---

## 1. 里程碑总览与依赖

```text
M0 骨架+契约冻结 ──▶ M1 视觉契约/lint/目录内核 ──▶ M2 FE 包 ──▶ M3 人读站 ──▶ M4 机读发布+验证 ──▶ M5 消费与代理发现
 (1 worker)          (3 并行)                      (5 并行)      (3 并行)       (2 并行)              (1 worker + 真实代理试验)
                                       W1c 目录内核 ─────────────────────────────▶ W4a 延续同一 owner
```

| 里程碑 | 并行 worker | 输入前提 | 出口（全部满足才进下一里程碑） |
|---|---|---|---|
| M0 | W0 | RFC 签字（D1/D5 可在 M0 内补签） | 空骨架上 install/build/lint/test/typecheck 全绿；§3 API 类型冻结；ownership 门禁生效 |
| M1 | W1a tokens · W1b lint · W1c catalog-core | M0 | 四上下文 token 解析与对比全过；N01–N09 负例失败正确；schema 与 descriptor 校验可用 |
| M2 | W2a ui-actions · W2b ui-forms-data · W2c split-keyboard · W2d shell-rail · W2e consumers | M1 | 14 个 FE 条目实现+示例+descriptor；从 tarball 安装的 v3/v4 两个消费 fixture 通过 |
| M3 | W3a docs-shell · W3b playground-tokens-showcase · W3c content | M2 | 静态站 dogfood 自身包；playground、token visualizer、catalog、showcase、ADR/recipe 可用；无 JS 可读 |
| M4 | W4a registry-publish · W4b release-verify | M3（W4a 可在 M2 后提前启动） | 机读产物齐全、一致、可复现；N10–N20 负例失败正确 |
| M5 | W5 consumer-agent-smoke | M4 | 全新消费仓由代理经 skill → index → item → raw → example 完成任务；版本回滚演练通过 |

**v0.1 条目清单（14 个，均 `stability: experimental`，包版本 `0.1.0`）**

| id | kind | 导入 | provenance | worker |
|---|---|---|---|---|
| `fe.tokens` | design-tokens | `@ob-foundry/tokens` | original + references | W1a |
| `fe.button` | react-component | `@ob-foundry/ui` `Button` | original + references | W2a |
| `fe.icon-button` | react-component | `@ob-foundry/ui` `IconButton` | original + references | W2a |
| `fe.badge` | react-component | `@ob-foundry/ui` `Badge` | original + references | W2a |
| `fe.status-badge` | react-component | `@ob-foundry/ui` `StatusBadge` | original + references | W2a |
| `fe.field` | react-component | `@ob-foundry/ui` `Field` + `TextInput` | original + references | W2b |
| `fe.select` | react-component | `@ob-foundry/ui` `Select` | original + references | W2b |
| `fe.checkbox` | react-component | `@ob-foundry/ui` `Checkbox` | original + references | W2b |
| `fe.table` | react-component | `@ob-foundry/ui` `Table*` + `EmptyState` + `LoadingState` | original + references | W2b |
| `fe.safe-image` | react-component | `@ob-foundry/ui` `SafeImage` | **extracted** | W2b |
| `fe.resizable-split` | react-component | `@ob-foundry/workspace` `ResizableSplit` | **extracted** | W2c |
| `fe.ime` | library | `@ob-foundry/workspace/keyboard` | **extracted** | W2c |
| `fe.activity-rail` | react-component | `@ob-foundry/workspace` `ActivityRail` | **extracted** | W2d |
| `fe.workspace-shell` | react-component | `@ob-foundry/workspace` `WorkspaceShell` | original + references | W2d |

---

## 2. M0 · 可重建骨架与契约冻结（W0，单 worker）

### W0 `scaffold` 拥有路径

```text
package.json  pnpm-workspace.yaml  turbo.json  tsconfig.base.json  .nvmrc  .npmrc  .gitignore
.changeset/**  .github/workflows/ci.yml
eslint.config.js  stylelint.config.js  .dependency-cruiser.cjs        # 仅创建；M1 起 owner 转 W1b
packages/frontend/{tokens,ui,workspace}/{package.json,tsconfig.json,tsup.config.ts}
packages/frontend/{ui,workspace}/src/index.ts                          # barrel，M0 后冻结
packages/frontend/{ui,workspace}/src/styles.css                        # @import 聚合，M0 后冻结
packages/frontend/{ui,workspace}/src/*/types.ts                        # §3 冻结类型，M0 后只读
packages/frontend/{ui,workspace}/src/*/{*.tsx,*.css}                   # 占位实现，M2 owner 覆写
packages/frontend/workspace/src/keyboard/index.ts                      # 子路径入口占位
packages/frontend/client-core/README.md                                # "Wave 1b"，无 package.json
packages/backend/{go,python,ts,rust}/README.md                         # RFC §3.4 契约正文
etc/{tokens,ui,workspace}.api.md                                       # API 快照基线
tooling/lint/ownership/{ownership.json,check.mjs}
apps/docs/package.json  apps/docs/next.config.mjs                      # 仅创建；M3 起 owner 转 W3a
content/adr/{0001-docs-stack,0002-token-scoping-and-tailwind-compat,0003-registry-schema-v1-amendments}.md
```

### 交付内容

1. **根脚本**（`package.json`）：`build` `typecheck` `lint` `test` `test:negative` `test:e2e` `test:consumers` `pack:all` `api:check` `registry:build` `docs:build` `dev:docs` `verify:release` `test:agent-replay` `check:ownership`。M0 时尚无实现的脚本以 `turbo run <task>` 挂空任务（无 workspace 声明该任务时为 no-op，exit 0）。
2. **`turbo.json`**：`build.dependsOn = ["^build"]`、`outputs = ["dist/**"]`；`registry:build.dependsOn = ["^build", "@ob-foundry/*#build"]`，`inputs` 含 `$TURBO_ROOT$/catalog/**`、`content/**`、`examples/**`、`skills/**`、`schemas/**`；`docs:build.dependsOn = ["registry:build"]`；`verify:release.dependsOn = ["docs:build", "pack:all"]`、`cache: false`；`globalEnv = ["FOUNDRY_RELEASE", "FOUNDRY_ORIGIN"]`。
3. **`pnpm-workspace.yaml`**：`apps/*`、`packages/frontend/*`（排除 `client-core` 直至 1b）、`tooling/*`、`examples/consumers/*`、`examples/fe.*`。
4. **包 manifest**（三包）：`"type": "module"`、`"sideEffects": ["*.css"]`、`exports` 严格按 RFC §3.2；`ui`/`workspace` 的 `peerDependencies` = `react`、`react-dom` `^18.3.0 || ^19.0.0` + `@ob-foundry/tokens` `~0.1.0`；`files: ["dist"]`。
5. **API 冻结**：把 §3 的全部类型写入各 `src/<module>/types.ts`；barrel 导出类型与占位组件（渲染 `null` 或抛 `NotImplementedError`，测试中标 `todo`）；用 `@microsoft/api-extractor` 生成 `etc/*.api.md` 基线，`pnpm api:check` 在 API 漂移时失败。
6. **ADR 0001–0003**：分别记录 RFC §4.1、§2.4–2.5、§3.5 的决定与工具精确版本。
7. **`.gitignore`** 增加 `.release/`、`apps/docs/out/`、`coverage/`、`playwright-report/`、`test-results/`。

### 验证与验收

```sh
pnpm install --frozen-lockfile
pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm api:check
pnpm turbo run build --dry=json | node -e 'const g=JSON.parse(require("fs").readFileSync(0));process.exit(g.tasks.some(t=>t.taskId==="@ob-foundry/ui#build"&&t.dependencies.includes("@ob-foundry/tokens#build"))?0:1)'
pnpm check:ownership W0
git grep -nE 'rule-studio|rule_studio|/Users/' -- packages tooling apps examples && exit 1 || true
```

- [ ] 干净 checkout 全部命令 exit 0；第二次 `pnpm build` 全部 cache hit；修改 `packages/frontend/tokens/src/` 任一文件后 `ui#build` 与 `workspace#build` 失效重建。
- [ ] `etc/*.api.md` 与 §3 逐项一致（评审人人工比对一次）。
- [ ] 故意让一个文件越界提交，`check:ownership` 失败。

---

## 3. 冻结的公开 API 契约（M0 写入，M2 实现）

> 所有组件 `forwardRef` 到根 DOM 元素；根元素带 `className` 透传（仅限布局，RFC §2.4-3）与 `data-ob="<Component>"`；可见文案全部可经 props/`labels` 注入，默认英文。

### 3.1 `@ob-foundry/tokens`

```ts
export type Theme = 'dark' | 'light';
export type Density = 'compact' | 'comfortable';
export const THEMES: readonly Theme[];                 // ['dark','light']
export const DENSITIES: readonly Density[];            // ['compact','comfortable']
export const DEFAULT_CONTEXT: { theme: 'dark'; density: 'comfortable' };
export type SysTokenPath = /* 生成的字面量联合，如 */ 'sys.surface.panel' | 'sys.ink.primary' | /* … */ never;
export type CompTokenPath = 'comp.split.handle.size' | 'comp.split.handle.hitArea' | 'comp.rail.width';
export function cssVar(path: SysTokenPath | CompTokenPath): `var(--ob-${string})`;   // 'sys.surface.panel' → 'var(--ob-sys-surface-panel)'
export function cssVarName(path: SysTokenPath | CompTokenPath): `--ob-${string}`;
export interface TokenIndexEntry { path: string; cssVar: `--ob-${string}`; type: 'color'|'dimension'|'duration'|'fontFamily'|'fontWeight'|'number'|'shadow'|'cubicBezier'; values: Record<`${Theme}/${Density}`, string> }
export const tokenIndex: readonly TokenIndexEntry[];
```

`dist/allowlist.json`（lint 消费）：`{ "version": "0.1.0", "vars": ["--ob-sys-surface-panel", …], "tailwind": { "v3": ["bg-ob-panel", …], "v4": ["bg-ob-panel", …] } }`，按字典序。

### 3.2 `@ob-foundry/ui`

```ts
import type { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, ImgHTMLAttributes, HTMLAttributes, TdHTMLAttributes, ThHTMLAttributes } from 'react';

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';
export type ControlSize = 'sm' | 'md';                                    // sm = compact 控件高，md = comfortable 控件高

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';              // default 'secondary'
  size?: ControlSize;                                                   // default 'md'
  loading?: boolean;          // true ⇒ aria-busy、禁止触发、保留宽度、显示 loadingLabel 文本（屏幕阅读器可读）
  loadingLabel?: string;      // default 'Loading'
  leadingIcon?: ReactNode; trailingIcon?: ReactNode;                    // 装饰，aria-hidden
}
export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
  'aria-label': string;       // 必填（类型层强制）
  icon: ReactNode;
  variant?: 'ghost' | 'secondary';                                      // default 'ghost'
  size?: ControlSize;
  pressed?: boolean;          // 定义时输出 aria-pressed（切换按钮）
}
export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;                // default 'neutral'
  variant?: 'soft' | 'outline';                                         // default 'soft'
  children: ReactNode;
}
export type Status = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: Status;
  label: string;              // 必填：状态永不只靠颜色
  icon?: ReactNode;           // 覆盖内置字形；内置 5 个最小 inline SVG（无图标库依赖）
}

export interface FieldProps {
  label: ReactNode; description?: ReactNode; error?: ReactNode; required?: boolean;
  children: ReactNode;        // 单个 TextInput/Select/Checkbox；Field 经 context 注入 id、aria-describedby、aria-invalid
}
export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'style'> {
  size?: ControlSize; invalid?: boolean; leading?: ReactNode; trailing?: ReactNode;
}
export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'style'> {
  size?: ControlSize; invalid?: boolean;
  options?: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>;   // 或直接传 <option> children
  placeholder?: string;       // 渲染为 value="" 的 disabled hidden option
}
export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'defaultChecked' | 'onChange' | 'style' | 'size'> {
  checked?: boolean | 'mixed'; defaultChecked?: boolean;
  onCheckedChange?(next: boolean, event: React.ChangeEvent<HTMLInputElement>): void;
  label?: ReactNode;          // 提供时渲染 <label> 包裹；否则调用方须提供 aria-label/aria-labelledby
}

export interface TableProps extends HTMLAttributes<HTMLTableElement> { stickyHeader?: boolean; caption?: ReactNode; }
export const TableHeader: (p: HTMLAttributes<HTMLTableSectionElement>) => JSX.Element;
export const TableBody:   (p: HTMLAttributes<HTMLTableSectionElement>) => JSX.Element;
export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> { selected?: boolean }   // ⇒ aria-selected + sys.action.selected
export interface TableHeadProps extends ThHTMLAttributes<HTMLTableCellElement> { numeric?: boolean; sort?: 'ascending' | 'descending' | 'none' }
export interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> { numeric?: boolean; mono?: boolean }   // numeric ⇒ tabular-nums + 右对齐
export interface EmptyStateProps { title: ReactNode; description?: ReactNode; action?: ReactNode; icon?: ReactNode }
export interface LoadingStateProps { label: string; inline?: boolean }   // role=status + aria-live=polite；reduced-motion 下无旋转但保留文字

export interface SafeImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'onError' | 'style'> {
  alt: string;                // 必填（装饰图传 ''）
  fallback?: ReactNode;       // 加载失败占位；default 内置中性占位 + alt 文本
  onLoadError?(src: string): void;
}
export const Button, IconButton, Badge, StatusBadge, Field, TextInput, Select, Checkbox,
             Table, TableHeader, TableBody, TableRow, TableHead, TableCell, EmptyState, LoadingState, SafeImage;
```

### 3.3 `@ob-foundry/workspace`

```ts
import type { ReactNode, ReactElement } from 'react';
import type { Theme, Density } from '@ob-foundry/tokens';

// ---- ResizableSplit ----
export interface SideConfig { defaultWidth: number; minWidth: number; maxWidth: number }   // px
export interface SplitWidths { left?: number; right?: number }
export interface SplitStorage { read(key: string): string | null; write(key: string, value: string): void }
export function createLocalStorageSplitStorage(namespace?: string): SplitStorage;   // 默认 namespace 'ob:split:v1:'；读写异常吞掉并返回 null/no-op
export interface ResizableSplitLabels { leftHandle: string; rightHandle: string }   // default 'Resize left panel' / 'Resize right panel'
export interface ResizableSplitProps {
  left?: ReactNode; children: ReactNode; right?: ReactNode;          // children = 中栏
  leftConfig?: SideConfig; rightConfig?: SideConfig;                 // 对应侧存在时必填（运行时 dev 警告）
  minCenterWidth?: number;                                           // default 取源实现值
  persistKey?: string;                                               // 无 ⇒ 不持久化；变化时重新读取（快速切换工作区）
  storage?: SplitStorage | null;                                     // default createLocalStorageSplitStorage()；null 禁用
  onWidthsChange?(widths: SplitWidths): void;                        // 提交时（拖动结束/键盘步进）触发，不在 pointermove 中触发
  labels?: Partial<ResizableSplitLabels>;
  className?: string;
}
export interface ResizeHandleProps {
  side: 'left' | 'right'; value: number; min: number; max: number;   // 必须是**生效后**（clamp 后）的值
  label: string; controls?: string;                                  // aria-controls
  onResize(next: number): void; onCommit(next: number): void; onReset(): void;
}
export function computeEffectiveWidths(input: {
  container: number; minCenter: number;
  left?: { requested: number; min: number; max: number };
  right?: { requested: number; min: number; max: number };
}): { left?: number; right?: number; center: number; leftBounds?: { min: number; max: number }; rightBounds?: { min: number; max: number } };
export const ResizableSplit, ResizeHandle;

// ---- ActivityRail ----
export interface ActivityRailItem { id: string; label: string; icon: ReactNode; href?: string; badge?: number | 'dot'; disabled?: boolean }
export interface ActivityRailProps {
  'aria-label': string;
  items: readonly ActivityRailItem[];
  selectedId?: string | null;                                        // ⇒ aria-current="page"
  onSelect?(id: string, event: React.MouseEvent | React.KeyboardEvent): void;
  footer?: ReactNode;                                                // 主题切换等由宿主注入
  showLabels?: boolean;                                              // default true（sys.type.meta 11px）
  renderLink?(props: { href: string; className: string; children: ReactNode; 'aria-current'?: 'page'; tabIndex: number; onKeyDown: React.KeyboardEventHandler }): ReactElement;   // 路由适配
  formatBadgeLabel?(item: ActivityRailItem): string;                // default `${label} (${n})` / `${label} (new)`
}
export const ActivityRail;

// ---- WorkspaceShell ----
export type ShellPane = 'main' | 'sidebar' | 'inspector';
export interface WorkspaceShellProps {
  titleBar?: ReactNode; rail?: ReactNode; sidebar?: ReactNode; children: ReactNode; inspector?: ReactNode; statusBar?: ReactNode;
  theme?: Theme; density?: Density;                                   // 定义时写入根 data-theme/data-density；不定义则继承
  split?: Pick<ResizableSplitProps, 'leftConfig' | 'rightConfig' | 'minCenterWidth' | 'persistKey' | 'storage' | 'labels' | 'onWidthsChange'>;
  narrowBreakpoint?: number;                                          // default 768，按**容器**宽度（ResizeObserver）判断
  narrowPane?: ShellPane; defaultNarrowPane?: ShellPane; onNarrowPaneChange?(pane: ShellPane): void;
  mainAs?: 'main' | 'div';                                            // default 'main'；嵌入已有 <main> 的页面时用 'div'
  labels?: Partial<{ showSidebar: string; showInspector: string; backToMain: string }>;
  className?: string;
}
export const WorkspaceShell;

// ---- @ob-foundry/workspace/keyboard ----
export type SendShortcut = 'enter' | 'mod-enter';
export interface KeyEventLike { key: string; keyCode?: number; which?: number; isComposing?: boolean; shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; nativeEvent?: { isComposing?: boolean; keyCode?: number } }
export function isImeComposing(event: KeyEventLike): boolean;        // isComposing ∨ nativeEvent.isComposing ∨ keyCode===229 ∨ key==='Process'
export function guardImeEnter<E extends KeyEventLike>(handler: (event: E) => void): (event: E) => void;   // Enter 且组合中 ⇒ 不调用 handler
export function isMacPlatform(nav?: { platform?: string; userAgent?: string; userAgentData?: { platform?: string } }): boolean;   // 无 navigator（SSR/静态导出）⇒ false
export function shouldSubmit(event: KeyEventLike, mode: SendShortcut, opts?: { isMac?: boolean }): boolean;
export function formatSendShortcutDisplay(mode: SendShortcut, opts?: { isMac?: boolean }): string;   // '↵' | '⌘↵' | 'Ctrl+Enter'，无中文
export function useImeSafeSubmit(mode: SendShortcut, onSubmit: () => void): {
  onKeyDown: React.KeyboardEventHandler; onCompositionStart: React.CompositionEventHandler; onCompositionEnd: React.CompositionEventHandler;
};
```

---

## 4. M1 · 视觉契约、Design Lint 与目录内核（3 并行）

### W1a `tokens`

**拥有**：`packages/frontend/tokens/**`（M0 的 `package.json#exports` 不得改动）、`catalog/items/fe.tokens.json`、`content/components/tokens.mdx`、`examples/fe.tokens/**`。

**实现**
1. `src/{ref,sys,comp}.tokens.json` + `src/contexts/{theme.dark,theme.light,density.compact,density.comfortable}.json`，角色与提案值严格按 RFC §2.2 表；DTCG 2025.10（color 为 `{colorSpace:"srgb",components,alpha}`，dimension 为 `{value,unit}`，`$type` 显式）。
2. `scripts/build.ts`：合并 base + 每轴一个 context → 四个已解析上下文；校验：跨轴同键覆盖 ⇒ 失败；别名不存在/类型不符/有环 ⇒ 失败；任一上下文缺键 ⇒ 失败。
3. 产物：`dist/css/tokens.css`（RFC §2.5 的 `:where()` 结构，每个作用域重声明全部本轴 `sys.*`，`ref.*` 不输出）、`dist/css/compat-dark-class.css`、`dist/tailwind/v4.css`（`@theme inline`，`ob-` 前缀）、`dist/tailwind/v3-preset.{js,cjs}`、`dist/dtcg/{dark,light}-{compact,comfortable}.json`（每份自包含）、`dist/dtcg/index.json`、`dist/allowlist.json`、`dist/index.js` + `.d.ts`（§3.1，`SysTokenPath` 由生成器写出）、`dist/reports/contrast.json`。
4. **对比门禁** `scripts/contrast.ts`：读 `src/contrast-pairs.json`（`[{fg, bg, kind: "text"|"large-text"|"non-text", composite?: [bgUnder]}]`），四上下文逐对算 WCAG 2.2 相对亮度；阈值 4.5 / 3.0 / 3.0；任一不过 ⇒ exit 1，并打印 `context fg bg ratio required`。对比表至少覆盖：`ink.{primary,secondary,muted}` × `surface.{canvas,chrome,panel,raised,overlay,sunken}`；`action.accent` 与 `action.accentInk`；`status.<tone>.fg` × `status.<tone>.bg` 与 × `surface.panel`；`border.control` × `surface.panel`（non-text）；`action.focus` × 全部 surface（non-text）；`ink.primary` × `action.selected`、× `action.hover`。
5. 若提案值不达标：**只能调整值，不能改路径或删除对**；调整写入 `content/components/tokens.mdx` 的"偏离提案"表。

**验证**
```sh
pnpm --filter @ob-foundry/tokens build && pnpm --filter @ob-foundry/tokens test
node -e 'const r=require("./packages/frontend/tokens/dist/reports/contrast.json");process.exit(r.failures.length?1:0)'
pnpm test:negative --filter tokens     # N06 缺亮色 context、N07 对比不达标、N08 跨轴重复覆盖
```
- [ ] 4 个 DTCG 文件均通过 `schemas/dtcg-profile.v1.json`（W1c 提供）与别名闭包检查；
- [ ] `tokens.css` 中无元素选择器，无 `--ob-ref-*`，所有选择器在 `:where()` 内；
- [ ] Vitest DOM 用例：嵌套 `<div data-theme="light"><div data-theme="dark">` 中 `getComputedStyle(...).getPropertyValue('--ob-sys-surface-panel')` 分别为两主题值；`.dark` 桥：`html` 无 class ⇒ light 值，有 `.dark` ⇒ dark 值，加 `data-theme="dark"` 后桥让位；
- [ ] reduced-motion 下三档 `sys.motion.*` 为 `0ms`。

### W1b `lint`

**拥有**：`tooling/lint/**`（除 `tooling/lint/ownership/**`）、根 `eslint.config.js`、`stylelint.config.js`、`.dependency-cruiser.cjs`。

**实现**：RFC §2.6 表中全部规则——`@ob-foundry/stylelint-plugin`（`ob/no-raw-color`、`ob/no-raw-dimension`、`ob/known-token`、`ob/no-global-selectors`）、`@ob-foundry/eslint-plugin`（`ob/no-arbitrary-value`、`ob/no-literal-style`、`ob/no-domain-terms`、`ob/no-deep-import`）、dependency-cruiser 规则（`no-circular`、`no-docs-reverse`、`no-ui-client-core`、`no-fe-be-cross`、`no-tokens-runtime`、`no-source-repo-path`）、产物扫描 `ob/no-source-leak`（扫 `packages/**/dist/**`、`.release/**`，匹配 `/Users/`、`rule-studio`、`rule_studio_`、`jws/`）、例外注释解析与过期检查。`known-token` 从 `@ob-foundry/tokens/allowlist.json` 读取；M1 内用 `tooling/lint/fixtures/allowlist.fixture.json` 开发，M1 出口切换到真实产物。领域词表 `tooling/lint/domain-terms.txt` 初始含：`preset reflux cleaning scopes proposal revision rsi dry-run dryrun task-run credential writeback brand rewind`（刻意不含 `scope`、`profile`：前者与 `<th scope>`、`FocusScope` 冲突，后者是通用词；整词、大小写不敏感匹配）。

**负例 fixtures**（`tooling/lint/fixtures/negative/<Nxx>/` + `expected.json { "tool": "stylelint|eslint|depcruise|leak", "ruleId": "...", "exitCode": 1|2 }`）：

| # | 输入 | 预期 |
|---|---|---|
| N01 | `.ob-X { border: 1px solid #444 }` | `ob/no-raw-color` |
| N02 | `<div className="bg-[#16161a] p-[7px]" />` | `ob/no-arbitrary-value` |
| N03 | `<div style={{ gap: 7, color: 'red' }} />` | `ob/no-literal-style` |
| N04 | `color: var(--ob-sys-surface-pnael)` | `ob/known-token` |
| N05 | `color: var(--ob-ref-panel)` | `ob/known-token` |
| N09 | `button { background: var(--ob-sys-surface-panel) }`（包 CSS） | `ob/no-global-selectors` |
| N15a | `packages/frontend/ui` 中 `import '@ob-foundry/client-core'` | depcruise `no-ui-client-core` |
| N15b | `packages/frontend/workspace` 中 `import '../../../apps/docs/x'` | depcruise `no-docs-reverse` |
| N15c | dist 中含字符串 `rule_studio_split_width_v1:` | `ob/no-source-leak` |
| N15d | 公开类型名 `PresetBadgeProps` | `ob/no-domain-terms` |

（N06–N08 属 W1a，N10–N20 属 M4。）

**验证**
```sh
pnpm --filter ./tooling/lint test
pnpm test:negative --filter lint       # 每个 fixture 以 expected.ruleId 失败，且对应正例通过
pnpm lint                              # 全仓（此时 ui/workspace 为占位实现）通过
```
- [ ] 每条规则至少 1 正例 + 1 负例；`pnpm test:negative` 报告"N 个负例全部按预期失败"，任一负例**通过**即 exit 1；
- [ ] 允许值（`currentColor`、`transparent`、`0`、`100%`、`--ob-private-*` 仅限声明文件）不误报。

### W1c `catalog-core`

**拥有**：`schemas/**`、`tooling/catalog/**`（M4 起 `tooling/catalog/src/verify/**` 转 W4b）。

**实现**
1. `schemas/registry-item.v1.json`、`registry-index.v1.json`：以 [Z] §3.3 为基线，落实 RFC §3.5 三处修订（`design-tokens` kind + 三支 `oneOf`；`provenance.references[]` 与 `rights` 格式；索引 `unlisted`）。`schemas/catalog-descriptor.v1.json`（人写字段，禁止可计算字段）。`schemas/dtcg-profile.v1.json`（[Z] §2.2 子集扩展到 color/dimension/duration/fontFamily/fontWeight/number/shadow/cubicBezier）。`schemas/backend-export.v1.json`（RFC §3.4）。全部 Draft 2020-12，相对 `$ref`。
2. `tooling/catalog/src/descriptor.ts`：加载并校验 `catalog/items/*.json`；id 唯一；`docs` 路径存在；`examples[].entry` 存在。
3. `tooling/catalog/src/extract/api.ts`：用 TS Compiler API 读取**包 `dist/*.d.ts`**（不是 `src`），按 descriptor 的 `importPath` + `symbol(s)` 解析导出，产出 `props[]`（`name`、原始类型文本、`required`、JSDoc `@default`）；符号不存在 ⇒ 失败。
4. `tooling/catalog/src/extract/tokens.ts`：解析包 CSS 中 `var(--ob-*)`，沿 `tokenIndex` 反解为 `sys.*`/`comp.*` 路径，输出直接依赖与传递闭包。
5. `tooling/catalog/src/model.ts`：`ReleaseModel = { release, baseUrl, items: RegistryItem[], tokens, nav }` 的组装（M4 在此之上做投影）。
6. 后端分支 fixture：`tooling/catalog/fixtures/backend/be.example-queue/foundry.export.json`（`unlisted: true`）。

**验证**
```sh
pnpm --filter ./tooling/catalog test
pnpm --filter ./tooling/catalog exec ajv compile --spec=draft2020 -s '../../schemas/*.json'
```
- [ ] [Z] §3.3 的 wire example（`fe.status-badge`）经修订后通过 item schema；
- [ ] 6 个 schema 反例按预期失败：错误单位、layer 与 id 前缀不符、`extracted` 缺 `commit`、`commit` 非 40 位十六进制、`stable` 缺 `compatibility`、`deprecated` 缺 `deprecation`；
- [ ] `fe.ime`（`kind: library`, `layer: frontend`）与 `fe.tokens`（`design-tokens`）合法；`be.example-queue` 合法且被索引生成器排除。

**M1 出口**：三者合入后 `pnpm build && pnpm lint && pnpm test && pnpm test:negative` 全绿，`known-token` 已读取真实 allowlist。

---

## 5. M2 · 前端包实现（5 并行）

### 通用要求（W2a–W2d）

- 组件 CSS 写在 M0 预建的 `src/<module>/<module>.css`，只用 `var(--ob-sys-*)`/`var(--ob-comp-*)`，类名 `.ob-<Component>`，变体用 `data-*`；根元素自带最小 reset（RFC §2.4-2）；聚焦态 `:focus-visible` 使用 `sys.action.focus` 2px 环；`@media (forced-colors: active)` 下边界与焦点可见。
- 每个条目交付：实现 + Vitest 单测/交互测 + `examples/<id>/`（`App.tsx` 入口、`package.json` 依赖 `workspace:*`、`expected.md` 预期结果、`App.test.tsx`）+ `catalog/items/<id>.json` + `content/components/<slug>.mdx`（用 `<Demo id>`、`<Props item>`、`<StateMatrix item>`、`<TokenRef>` 占位组件，M3/M4 负责渲染与投影）。
- 示例只能从**包名**导入（`@ob-foundry/ui`），禁止相对路径进包源码。
- 覆盖率：`ui` ≥ 85% 行，`workspace` ≥ 90% 行（`vitest --coverage`）。
- 构建产物：`styles.css` 与 `styles.unlayered.css` 选择器集合一致（脚本比较），`ui`+`workspace` 两份 `styles.css` 合计 minified ≤ 20 KB。

### W2a `ui-actions`

**拥有**：`packages/frontend/ui/src/{button,icon-button,badge,status-badge}/**`（除 `types.ts`）、`examples/fe.{button,icon-button,badge,status-badge}/**`、`catalog/items/fe.{button,icon-button,badge,status-badge}.json`、`content/components/{button,icon-button,badge,status-badge}.mdx`。

| 条目 | provenance（`$SRC_SHA`） | 剥离 | 必须达成 |
|---|---|---|---|
| `fe.button` | original；references `frontend/src/index.css:51–69`（`.rsi-button`：边线 currentColor 18%、hover 7%、disabled opacity .45） | `color-mix(currentColor)` 半透明做法 → 不透明 `sys.action.*`；`rsi-` 前缀 | 4 变体 × 2 尺寸；`loading` 时 `aria-busy`、`disabled` 语义且宽度不跳；`type` 默认 `button`（防表单误提交） |
| `fe.icon-button` | original；references `frontend/src/components/ActivityRail.tsx`（18px 图标、1.75 描边） | Lucide 依赖 → `icon` slot | `aria-label` 类型必填；命中区 ≥ `sys.size.hitTarget`（与视觉尺寸分离，[A] §3 "分开图标尺寸、点击区与控件高度"）；`pressed` ⇒ `aria-pressed` |
| `fe.badge` | original；references `frontend/src/index.css:51–69`（`.rsi-pill` 实为 6px 圆角） | — | 6 tone × 2 variant；`sys.type.meta` |
| `fe.status-badge` | original；references `frontend/src/components/reflux/formatters.tsx:88–124`（`CleaningBadge`/`ChangeTypeBadge`）、`frontend/src/index.css:64–69`（valid/excluded/needs_verification 色） | 清洗状态枚举、阶段映射、`data-status` 业务值 → 通用 `Status` | `label` 必填且可见；内置字形在单色/forced-colors 下可区分（形状不同：✓ ! × i ·）；Playwright 在 `filter: grayscale(1)` 截图下 5 态仍可辨（人工核一次 + 字形 DOM 断言） |

### W2b `ui-forms-data`

**拥有**：`packages/frontend/ui/src/{field,text-input,select,checkbox,table,state,safe-image}/**`（除 `types.ts`）、`examples/fe.{field,select,checkbox,table,safe-image}/**`、对应 `catalog/items/*.json` 与 `content/components/*.mdx`。

| 条目 | provenance（`$SRC_SHA`） | 剥离 | 必须保留 / 达成 |
|---|---|---|---|
| `fe.field`（`Field`+`TextInput`） | original；references `frontend/src/components/reflux/RefluxFilterBar.tsx:99–169` | 筛选参数、防抖、中文占位 | `Field` 自动关联 `label[for]`、`aria-describedby`（description+error）、`aria-invalid`；`required` 可见标记 + 原生 `required` |
| `fe.select` | original；同上 | 业务选项 | 原生 `<select>`（保留系统可访问性与移动端选择器）；`placeholder` 选项；暗色下 `option` 用 `Canvas/CanvasText`（[A] §3 select option 处理）由 `color-scheme` 保证 |
| `fe.checkbox` | original；references `frontend/src/components/reflux/RefluxTable.tsx:135–151`（整页勾选、半选） | 跨页选择模型 | `checked="mixed"` ⇒ 通过 ref 设置 `indeterminate=true` 且 `aria-checked="mixed"`；点击 mixed ⇒ `onCheckedChange(true)`；有效禁用 |
| `fe.table` | original；references `RefluxTable.tsx:135–172`（sticky 表头、行分隔）、`:434–496`（状态页脚）、`frontend/src/components/tasks/TaskPanel.tsx:332–349` | 分页、批量栏、行选择模型（→ 1b `FilterBar/Table`） | 语义 `table/thead/tbody/th[scope]`；`stickyHeader` 用 `position: sticky` + `sys.layer.sticky`；`numeric` 列 `tabular-nums` 右对齐；`selected` ⇒ `aria-selected`；`EmptyState`、`LoadingState`（`role=status`，文字常驻） |
| `fe.safe-image` | **extracted**：`frontend/src/components/reflux/formatters.tsx:126–150`（`SafeImage`，25 行） | Lucide 占位图标 → 内置中性占位；Tailwind 类 | `src` 变化时重置失败态（关键回归点）；默认 `loading="lazy"`、`decoding="async"`；失败占位保留 `alt` 文本；`onLoadError` 回调 |

### W2c `split-keyboard`

**拥有**：`packages/frontend/workspace/src/{split,keyboard}/**`（除 `types.ts`）、`examples/fe.{resizable-split,ime}/**`、`catalog/items/fe.{resizable-split,ime}.json`、`content/components/{resizable-split,ime}.mdx`。**合并优先级最高**（W2d 依赖）。

**`fe.resizable-split` — extracted**
- 源：`frontend/src/components/common/ResizableSplit.tsx`（468 LOC）；`ResizeHandle` L56–96、`computeEffectiveWidths` L117–197、`ResizableSplit` L199 起。仅直接依赖 React（[A] Tier 2）。
- 剥离：存储键 `rule_studio_split_width_v1:` → `persistKey` + 注入的 `SplitStorage`（默认 namespace `ob:split:v1:`）；源中的提示文案 → `labels`；Tailwind 类 → `split.css`（拖动热区 100ms 过渡 → `sys.motion.fast`）；热区尺寸 → `comp.split.handle.{size,hitArea}`。
- **必须保留的行为（每条对应至少一个测试，测试名以 `[preserve-N]` 前缀）**：
  1. `[preserve-1]` 预算分配：中栏最小宽度优先，左右侧按源 `computeEffectiveWidths` 的顺序与规则让出宽度——先以纯函数表驱动测试复刻源行为（输入/输出对照表由 worker 读源后写入测试，PR 中列出源行号）。
  2. `[preserve-2]` 极窄容器下源中的 140px / 160px 两个侧栏下限按源原样映射到对应侧。
  3. `[preserve-3]` ARIA：handle 为 `role="separator"`、`aria-orientation="vertical"`、`tabIndex=0`、`aria-valuenow/min/max`；**当生效宽度已被压到配置 min 以下时，`aria-valuemin/max` 同步为生效边界**（[A] §5-1）。
  4. `[preserve-4]` 键盘：方向键步进、Shift 大步进、Home/End 到边界、源中的重置手势恢复 `defaultWidth`；步长取源值。
  5. `[preserve-5]` 指针拖动使用 pointer capture；拖动期间临时写 `document.body.style.cursor` 与 `userSelect`，**在 pointerup、pointercancel、lostpointercapture 以及组件卸载时全部复位**（卸载中途拖动的测试必须存在）。
  6. `[preserve-6]` 容器观测：`ResizeObserver` 驱动重新计算；无 `ResizeObserver` 环境（jsdom/SSR）不崩溃。
  7. `[preserve-7]` 持久化：读写失败（`localStorage` 抛错、隐私模式、配额）静默降级为内存；存储值非法/越界时 clamp 或回退默认；`persistKey` 变化（快速切换工作区）时重新读取，不把上一工作区宽度写入新 key。
  8. `[preserve-8]` 拖动中只更新私有变量 `--ob-private-split-left/right`，`onWidthsChange` 仅在提交时触发一次。
  9. `[preserve-9]` 左右栏均可缺省；双侧同时存在时两个 handle 各自独立可聚焦、互不影响。
- 新增（Foundry 修正）：SSR/静态导出首帧用 `defaultWidth` 渲染、水合后再读存储，避免水合不匹配。

**`fe.ime` — extracted**
- 源：`frontend/src/utils/ime.ts`（60 LOC）；`isImeComposing` L8、`guardImeEnter` L25、`isMacPlatform` L31、`formatSendShortcutDisplay` L38。调用参考 `frontend/src/components/common/ChatComposer.tsx:55–103`（只读参考，ChatComposer 本身属 1b）。
- 剥离：对业务类型 `SendShortcutMode` 的导入 → 本地 `SendShortcut = 'enter' | 'mod-enter'`；中文提示文案；若源签名与 §3.3 不同，保留源语义，以 §3.3 签名对外。
- **必须保留**：`[preserve-1]` `isComposing`（事件与 `nativeEvent` 两处）；`[preserve-2]` legacy `keyCode === 229`；`[preserve-3]` `key === 'Process'`；`[preserve-4]` Mac 判定（`userAgentData.platform` 优先，回退 `platform`/`userAgent`），无 `navigator` 时返回 false 不抛错。
- 新增测试：Safari 序列"`compositionend` 先于 `keydown(Enter, isComposing=false, keyCode=229)`"不提交；Chrome 序列"`keydown(Enter, isComposing=true)`"不提交；组合结束后的下一次 Enter 正常提交；`mod-enter` 模式下 Mac 用 `metaKey`、其余用 `ctrlKey`；`Shift+Enter` 永不提交。核心函数无 React 依赖（DOM 类型即可），`useImeSafeSubmit` 是唯一的 React 薄适配。

### W2d `shell-rail`

**拥有**：`packages/frontend/workspace/src/{shell,rail}/**`（除 `types.ts`）、`examples/fe.{workspace-shell,activity-rail}/**`、`catalog/items/fe.{workspace-shell,activity-rail}.json`、`content/components/{workspace-shell,activity-rail}.mdx`。先做 ActivityRail；`WorkspaceShell` 集成测试在 W2c 合入后完成。

**`fe.activity-rail` — extracted**
- 源：`frontend/src/components/ActivityRail.tsx`（138 LOC；`ActivityRail` L22；rail 背景 L59 `#f4f4f5 / #111114` → `sys.surface.chrome`）。
- 剥离：`NavSection` 业务枚举、等待任务计数、聊天提问提醒、主题切换入口、Lucide 依赖 → `items[]`、`badge`、`footer`、`icon` slot。
- 保留：70px 宽 → `comp.rail.width`；徽标计数与注意点；选中态（源 `shadow-sm` → `sys.action.selected` 底色，不用阴影表达选中）。
- **有意变更（写入 provenance.changes）**：标签 10px → `sys.type.meta` 11px（RFC T5）；选中使用 `aria-current="page"`；新增 roving tabindex（↑/↓/Home/End，Enter/Space 激活，禁用项跳过）。
- 测试：`badge > 99` 显示 `99+` 而可访问名给精确数；`'dot'` 的可访问名含"new"（可经 `formatBadgeLabel` 本地化）；`renderLink` 路径与 button 路径键盘行为一致。

**`fe.workspace-shell` — original + references**
- references：`frontend/src/App.tsx:1357`（36px 标题栏 → `sys.size.titleBar`）、`frontend/src/components/rules/RulesWorkspace.tsx`（三栏 slots）、`frontend/src/components/scopes/ScopesWorkspace.tsx`（多栏验收参考）、`frontend/src/index.css` 根 `html,body,#root {height:100%; overflow:hidden}`（**不复制**：Shell 只填满父容器，[A] §3）。
- 结构：`titleBar` / `rail` / `ResizableSplit(sidebar | main | inspector)` / `statusBar`；区域 landmark：rail 由 ActivityRail 自带 `<nav>`，sidebar `<aside>`，inspector `<aside>`，main 按 `mainAs`。各 pane 独立滚动，`scrollbar-width: thin; scrollbar-color: var(--ob-sys-border-control) transparent`。
- 窄屏（容器宽 < `narrowBreakpoint`）：只显示 `narrowPane` 指定的一个 pane，titleBar 提供 `showSidebar`/`showInspector`/`backToMain` 按钮；切换后焦点移到目标 pane 首个可聚焦元素（无则 pane 容器 `tabIndex=-1`），返回时还原到触发按钮。v0.1 为**非模态**切换；模态抽屉属 1b Overlay。
- `theme`/`density` 只写 Shell 根元素的 `data-*`，绝不修改 `document.documentElement`。
- 测试：嵌套两个 Shell 分别 dark/light 互不影响；容器 767/768/769px 边界；焦点往返；`mainAs="div"` 时页面不出现两个 `main` landmark。

### W2e `consumers`

**拥有**：`examples/consumers/{vite-tw3-react18,next-tw4-react19}/**`、`examples/consumers/run.mjs`。

1. **`vite-tw3-react18`**（复刻 [A] §2 基线，不引用源仓）：React 18.3.1、Vite 6.4.x、Tailwind 3.4.19、PostCSS、Autoprefixer、`darkMode: 'class'`、preflight 开启；`tailwind.config.js` 使用 `@ob-foundry/tokens/tailwind-v3` preset；入口按序引入 `@ob-foundry/tokens/css`、`@ob-foundry/tokens/css/compat-dark-class.css`、`@ob-foundry/ui/styles.unlayered.css`、`@ob-foundry/workspace/styles.unlayered.css`、自身 `index.css`（含 `@tailwind base/components/utilities`）。页面：`WorkspaceShell` + `ActivityRail` + `Table` + `Button` + `StatusBadge` + 一个用 `bg-ob-panel` 的自有 div + 一个 `.dark` 切换按钮。
2. **`next-tw4-react19`**：Next.js（App Router，`output: 'export'`）+ React 19 + Tailwind v4；`globals.css` 为 `@layer theme, base, ob, components, utilities;` + `@import "tailwindcss";` + `@import "@ob-foundry/tokens/css";` + `@import "@ob-foundry/tokens/tailwind-v4.css";` + `@import "@ob-foundry/ui/styles.css";` + workspace 同理（包 CSS 自带 `@layer ob.reset, ob.components`，**不要**再用 `layer(ob)` 包一层，否则会嵌套成 `ob.ob.*`）。页面同上，另加嵌套 `data-theme="light"` 预览块。
3. **`run.mjs`**：`pnpm pack:all` 生成 `.release/tarballs/*.tgz` → 将两个 fixture 复制到系统临时目录 → 以 `file:` 指向 tarball 安装（**不是** workspace 链接）→ `typecheck`、`build` → 启动预览 → Playwright 断言。

**断言（两个 fixture 都跑）**
- [ ] `Button[data-variant=primary]` 的 computed `background-color` 等于当前上下文 `--ob-sys-action-accent` 解析值（v3：切换 `.dark` 前后两值；v4：外层 dark、嵌套块 light）；
- [ ] Tailwind preflight 未把 ob 按钮背景重置为透明；消费方 `className="mt-4"` 生效且不影响 ob 颜色；
- [ ] `bg-ob-panel` 自有 div 与 `Table` 背景一致；
- [ ] `pnpm why react` / `npm ls react` 只有一份 React；
- [ ] 消费方 Tailwind `content` 未包含 `node_modules/@ob-foundry`（脚本检查配置）而样式完整；
- [ ] `publint` 与 `attw --pack` 对三包 0 error。

**M2 出口命令**
```sh
pnpm build && pnpm lint && pnpm typecheck && pnpm api:check
pnpm --filter @ob-foundry/ui --filter @ob-foundry/workspace test -- --coverage
pnpm test:e2e --project=examples          # Playwright 跑全部 examples/fe.*（键盘、指针、焦点、axe）
pnpm pack:all && pnpm test:consumers
```
- [ ] 14 个 descriptor 通过 `catalog-descriptor.v1`；4 个 extracted 条目（`fe.safe-image`、`fe.resizable-split`、`fe.ime`、`fe.activity-rail`）含 40 位 `commit = $SRC_SHA`、`path`、`changes`；
- [ ] axe：examples 中 0 个 serious/critical；
- [ ] `git grep -nE 'rule_studio|rule-studio' packages/` 无结果（provenance 只在 `catalog/items/*.json`）。

---

## 6. M3 · 人读站（3 并行）

### W3a `docs-shell`

**拥有**：`apps/docs/**`，**除** `apps/docs/app/{playground,tokens,showcase}/**`、`apps/docs/components/{playground,tokens,showcase}/**`（归 W3b）。

**实现**
1. Next.js App Router + `fumadocs-core`（headless）+ `fumadocs-mdx`；`next.config.mjs`：`output: 'export'`、`basePath: '/v/' + process.env.FOUNDRY_RELEASE`、`trailingSlash: true`、`images.unoptimized: true`。不安装 `fumadocs-ui`。
2. 站点外壳 = `WorkspaceShell` + `ActivityRail`（Docs / Catalog / Tokens / Playground / Showcase）+ `ResizableSplit`（`persistKey="ob-docs:split"`）；`ob-no-deep-import` 生效，所有 `@ob-foundry/*` 只经 `exports` 导入。
3. 主题：`<html data-theme>` 由内联阻塞脚本在首帧前根据 `localStorage['ob-docs:theme']` → `prefers-color-scheme` 设置（站点策略，**不进包**）；密度切换写 `data-density`。Geist 经 `next/font/local` 自托管。
4. 路由：`/`、`/docs/[...slug]`（`generateStaticParams` 从 release model 枚举，`dynamicParams = false`）、`/docs/catalog`、`/docs/frontend/[slug]`。条目页右侧 inspector：owner、stability、provenance、package@version、复制 import、`raw` 与 `registry/<id>.json` 链接。
5. MDX 组件（HTML 端）：`<Demo id>`（client island，从 `examples/<id>/App.tsx` 动态导入；旁边始终 SSR 渲染源码块 + `expected.md`）、`<Props item>`（读 release model 的 `api.props`）、`<StateMatrix item>`（静态表；交互版在 playground）、`<TokenRef path>`。
6. 搜索：Fumadocs static search，构建期导出索引；中文用 `@orama/tokenizers/mandarin`；⌘K / Ctrl+K 打开，↑↓ 浏览，Enter 跳转，Esc 关闭并还原焦点。
7. Catalog 页：按 layer/kind/language/stability/owner 过滤（URL query 可复现），列表用 `Table`。

### W3b `playground-tokens-showcase`

**拥有**：上面 W3a 排除的路径 + `examples/showcase-build-log/**`。

1. `/playground/[id]`：props 编辑器（只暴露 descriptor 中声明可编辑的 props）；状态矩阵 = 变体 × {default, hover, focus-visible, active, disabled, loading（若适用）} × theme × density，hover/focus 由真实事件驱动（不伪造类名）；URL query 序列化完整状态；页面右侧显示等价代码。
2. `/tokens`：Token Visualizer——角色树 → 四上下文值、别名链、CSS 变量名、Tailwind v3/v4 类名、使用者反查（来自 `tokenDependencies`）、对比徽标（`StatusBadge`：pass/fail + 比值，数据来自 `contrast.json`）；字体样张（汉字、拉丁、数字表格、代码）；间距/行高比例预览；动效播放，`prefers-reduced-motion` 下显示 0ms。
3. `/showcase/build-log`：中性"Build Log & Diff Workbench"——左：`ActivityRail` + 项目 `Table`（`numeric` 列耗时）；中：日志（`sys.surface.sunken`、mono、`tabular-nums` 时间戳、`LoadingState` 流式占位）；右：变更文件列表 + 纯文本 `<pre>` 内容（1b 换 `UnifiedDiffBlock`）。fixture `examples/showcase-build-log/data.json` 为合成数据，零领域词。

### W3c `content`

**拥有**：`content/{guides,recipes,rfc,start}/**`、`content/adr/**`（M0 的 0001–0003 之外）、`content/index.mdx`。不含 `content/components/**`（归各 M2 worker）与 `skills/**`（归 W4a）。

1. `start/vite-tailwind-v3.mdx`、`start/next-tailwind-v4.mdx`：代码块全部引用 `examples/consumers/*` 文件（`<Include path>`，M4 投影为原文）。
2. `guides/theming-and-density.mdx`（RFC §2.5 合同、`.dark` 桥、嵌套作用域、定制面边界）、`guides/design-lint.mdx`、`guides/architecture.mdx`（FE/BE 依赖方向、包 DAG）。
3. `recipes/migrate-from-tailwind-v3-dark-class.mdx`：**迁移映射表**——`#fafafa/#0c0c0e`→`sys.surface.canvas`，`#f4f4f5/#111114`（rail/标题栏）与 `#141417`（侧栏）→`sys.surface.chrome`，white/`#0c0c0e` 内容面→`sys.surface.panel`，`border-zinc-200/dark:border-zinc-800`→`sys.border.subtle`，`text-zinc-500/400`→`sys.ink.muted`，`#047857/#6ee7b7`→`sys.status.success.fg` 等（全部取自 [A] §3）；`text-[10px]`/`text-[9px]`→`sys.type.meta`；`shadow-2xs`、`rounded-xs`（Tailwind 3 中不存在的类，[A] §3）→ 删除或 `sys.elevation.raised`/`sys.radius.sm`；回退版本与检查命令。
4. `adr/0004-v0.1-scope.mdx`（D3 结论）、`adr/0005-docs-visibility.mdx`（D5 结论）。

**M3 出口**
```sh
FOUNDRY_RELEASE=0.1.0 pnpm docs:build
pnpm test:e2e --project=docs
```
- [ ] 宽窗（1440）三栏、窄窗（375、767）单 pane 切换；键盘完成：打开搜索→选中结果→打开 inspector→关闭→焦点回到触发点；
- [ ] Playwright `javaScriptEnabled: false`：所有 `/docs/**` 页可读到正文、示例源码、Props 表与 raw/JSON 链接；
- [ ] 中文查询（如"分栏"）与英文查询（"ResizableSplit"）都命中 `fe.resizable-split`；
- [ ] axe：0 serious/critical（两主题 × 两密度）；
- [ ] 站点构建产物 grep 不到 `@ob-foundry/*/src` 或 `dist/` 深路径。

---

## 7. M4 · 机读发布与 Release 验证（2 并行）

### W4a `registry-publish`

**拥有**：`tooling/catalog/**`（除 `src/verify/**`）、`skills/ob-foundry/SKILL.md`。可在 M2 出口后提前开工。

1. **投影器** `src/project/`：unified + `remark-mdx`；注册表 `{ Demo, Props, StateMatrix, TokenRef, Include }` → Markdown（RFC §4.3 规则）；遇到未注册 JSX/MDX 元素、残留 `import`/`export`、表达式节点 ⇒ 抛错并指出文件:行。
2. **生成** `.release/<ver>/`：`registry.json`（按 id 排序，`sha256` = 详情文件最终字节摘要，排除 `unlisted`）、`registry/<id>.json`、`raw/<section>/<slug>.md`、`llms.txt`、`llms-full.txt`（>1 MiB 按 layer 分卷，不截断）、`schemas/*.v1.json`、`tokens.json` + `tokens/index.json` + `tokens/<theme>/<density>.json`、`skills/ob-foundry/SKILL.md`、`examples/<id>/**`、`release.json`、`mime.json`。
3. **组装** `src/assemble.ts`：`apps/docs/out/` + `.release/<ver>/` → `.release/site/v/<ver>/**`；根别名 = 机器文件字节拷贝 + HTML 跳转页。
4. **确定性**：JSON 稳定键序 + 2 空格 + 末尾换行；无时间戳；路径 POSIX；`release.json.builtAt = null`。
5. `SKILL.md`：按 [Z] §3.4 模板，补充 `.ob-foundry.json` 配置、"以 lockfile 版本选 release"、"不抓 HTML"、缺口上报格式。
6. **发布门禁**：任何 item 的 `provenance.rights` 含 `PENDING` ⇒ `registry:build --release` 失败（开发模式仅警告）。

### W4b `release-verify`

**拥有**：`tooling/catalog/src/verify/**`、`tooling/catalog/fixtures/negative/**`、`.github/workflows/ci.yml`（M4 起）。

1. `verify/serve.ts`：只按 `mime.json` 返回 Content-Type 的严格静态服务器；未知路径 404（不回落 HTML）。
2. `verify/checks.ts`：遍历 `.release/site/**`——所有链接可达；`.md`/`.txt`/`.json`/schema MIME 正确且 UTF-8；JSON 通过对应 schema；索引摘要与详情字节一致；raw 中无 `import`/`export`/JSX 残留；index 中每个 id 恰有一份详情与一份 raw；快照内链接不跨版本；未知 id 的 `registry/<id>.json` 返回 404。
3. `verify/determinism.ts`：两个干净临时目录各自 `pnpm install --frozen-lockfile && pnpm registry:build && pnpm docs:build`，`.release/site/**` 逐字节比较，差异文件列表作为失败输出。
4. `verify/drift.ts`：比较 registry `examples[].code` 与 `examples/<id>/App.tsx` 字节；Props 表 HTML 与 `api.props` 一致；`tokenDependencies` 与 CSS 抽取一致。
5. CI workflow：PR 跑 RFC §5.3 全链；`packages/backend/**` 路径过滤矩阵（v0.1 只有 README，job 为占位）。

**负例（`tooling/catalog/fixtures/negative/<Nxx>/`，`pnpm test:negative` 统一驱动）**

| # | 注入 | 预期失败点 |
|---|---|---|
| N10 | 两个 descriptor 同 id | `descriptor` 唯一性 |
| N11 | descriptor `symbol: "SplitPane"`（不存在的导出） | `extract/api` |
| N12 | CSS 引用了 `tokenIndex` 中不存在的路径（绕过 lint 的产物） | `extract/tokens` 悬空依赖 |
| N13 | 删除 `examples/fe.button/App.tsx` 或改其 1 字节而不重建 | `drift` 示例不一致 |
| N14 | MDX 中出现 `<Callout>`（未注册） | `project` 未注册节点 |
| N16 | `provenance.commit: "4cc384c"` | item schema |
| N17 | 篡改 `registry/fe.button.json` 1 字节 | `checks` 摘要不符 |
| N18 | `mime.json` 去掉 `.md` 映射 | `checks` MIME（`.md` 被当 `application/octet-stream`/HTML） |
| N19 | raw 中链接 `/v/0.0.9/…` | `checks` 跨版本链接 |
| N20 | `rights: "…approved-by=PENDING…"` + `--release` | 发布门禁 |

**M4 出口**
```sh
FOUNDRY_RELEASE=0.1.0 FOUNDRY_ORIGIN=http://127.0.0.1:4173 pnpm registry:build
FOUNDRY_RELEASE=0.1.0 pnpm docs:build && pnpm verify:release
pnpm test:negative                     # N01–N20 全部按预期失败
curl -sI http://127.0.0.1:4173/v/0.1.0/raw/frontend/resizable-split.md | grep -i 'content-type: text/markdown'
curl -s  http://127.0.0.1:4173/registry.json | jq -e '.baseUrl=="http://127.0.0.1:4173/v/0.1.0/" and (.items|length)==14'
```
- [ ] 14 个公开条目全部在 index；`be.example-queue` 不在；
- [ ] 双构建逐字节一致；
- [ ] `llms.txt` 全部链接为快照绝对 URL；`llms-full.txt` 包含 14 篇条目 raw + start/guides/recipes。

---

## 8. M5 · 下游消费与代理发现冒烟（W5）

**拥有**：`examples/consumers/agent-smoke/**`、`research/acceptance/v0.1-agent-smoke.md`。

1. **fixture 仓**：`agent-smoke/` 为一个只含 Vite + React 18 + Tailwind 3 最小脚手架的空白项目，已安装 `@ob-foundry/{tokens,ui}@0.1.0` tarball，`AGENTS.md` 含一行"使用组织 UI 前读 ob-foundry skill"，`.ob-foundry.json = {"catalogBase":"http://127.0.0.1:4173","release":"0.1.0"}`，`.agents/skills/ob-foundry/SKILL.md` 为发布版拷贝。仓内**没有**任何 ob-foundry 示例代码。
2. **协议回放**（CI 可重复）`agent-smoke/replay/replay.ts`：模拟代理按 `SKILL.md` 步骤 GET `/v/0.1.0/llms.txt` → `registry.json` → `registry/fe.status-badge.json`（校验 sha256 与 schema）→ `raw/frontend/status-badge.md` → `examples/fe.status-badge/App.tsx`；记录 URL 清单；断言**未请求任何 `.html`**、总请求 ≤ 6。
3. **任务**："显示一个'通过'状态，支持亮暗主题切换"。回放脚本写入参考实现后运行 fixture 的 `typecheck`、`lint`（含 `@ob-foundry/eslint-plugin` 规则）、`test`（断言 `StatusBadge` 可见文本、无新颜色字面量、无硬编码间距、只从 `@ob-foundry/ui` 导入、`package.json` 版本精确为 `0.1.0`）。
4. **缺口路径**：请求 `registry/fe.nonexistent.json` ⇒ 404 且 SKILL 指示的缺口报告格式被产出；把 fixture 的已装版本改成 `0.0.9` ⇒ 回放报告"release 与 lockfile 不匹配"并 exit 2。
5. **版本演练**：生成 `0.1.1-rc` 快照并切换根别名 → 切回 `0.1.0` → 重跑第 2–3 步结果不变。
6. **真实代理试验**（一次，无额外提示）：由 Stage 4 评审指派一个独立 Astra 6.2 编码代理，只给 fixture 仓与上述任务句。记录：模型与宿主版本、抓取的 URL 列表、是否抓取 HTML、最终 diff、检查结果。写入 `research/acceptance/v0.1-agent-smoke.md`。

**M5 出口**
```sh
pnpm verify:release && pnpm test:agent-replay
```
- [ ] 回放全绿；真实代理试验通过全部第 3 步检查，或失败原因被记录为 SKILL/文档缺陷并回到 M4 修复后重试；
- [ ] 版本演练前后 `0.1.0` 结果一致。

---

## 9. Stage 4 独立验收清单（Astra 6.2 评审用）

评审在全新 clone 上执行，不读 worker 的 PR 描述作为证据：

1. `pnpm install --frozen-lockfile && pnpm build && pnpm lint && pnpm typecheck && pnpm test && pnpm api:check && pnpm test:negative && pnpm test:e2e && pnpm test:consumers && pnpm verify:release && pnpm test:agent-replay` 全部 exit 0。
2. 随机抽 2 条负例，手工删除其防线（如注释掉一条 Stylelint 规则），确认 `pnpm test:negative` 变红——证明负例测试本身有效。
3. 对 `fe.resizable-split` 与 `fe.ime`：用 `git -C $SRC show $SRC_SHA:<path>` 对照源，逐条核对 §5 W2c 的 `[preserve-N]` 是否都有对应测试且语义一致。
4. `git grep -nE 'rule_studio|/Users/|jws/' -- . ':!research' ':!docs' ':!catalog/items'` 无结果；`catalog/items` 中 provenance 只出现 `$SRC_SHA`。
5. `.release/site/registry.json` 中 14 条目、无 `PENDING`、无 `unlisted`。
6. 在两个消费 fixture 中目测：dark/light × compact/comfortable 四态截图；StatusBadge 灰度可辨；焦点环在所有表面可见。
7. 与 RFC 逐项核对：不变量 I1–I7、§2.5 作用域合同、§3.3 护栏、§4.3 端点表、§8 各决定的落实情况。输出 `research/acceptance/v0.1-review.md`：通过项、阻断项（含复现命令）、非阻断建议。

---

## 10. Wave 1b（P1）Backlog —— v0.1 发布后立即可派

> 全部沿用本计划 §0 规则；源 SHA 不变；每项须新增 registry 条目、示例、负例。所有 Overlay 依赖 B1 先合入。

| # | 条目 / 包入口 | 源（`$SRC_SHA`） | 剥离 | 必须保留 / 新增 | 依赖 | 出口 |
|---|---|---|---|---|---|---|
| B1 | `fe.overlay` 基础：`Portal`、`FocusScope`、`useDismiss`、`LayerStack`（`@ob-foundry/ui`） | `components/common/RewindConfirmModal.tsx:34–70`（dismiss、层壳）；`components/runtime/AgentChatHeaderControls.tsx:91–103,200–203,290–292`（外点检测、锚定） | 回退/fork 业务、profile/分支策略 | 焦点进入/陷获/还原；Escape **只关闭最上层**；嵌套靠 portal 顺序而非 z 递增（RFC T8）；portal 继承 `data-theme/density`（负例：portal 丢主题） | v0.1 | 键盘全流程 + 嵌套 3 层 Escape 测试 |
| B2 | `fe.dialog`、`fe.drawer` | `RewindConfirmModal.tsx`（210 LOC，busy 时禁止关闭）；`components/presets/PresetDetailDrawer.tsx:107–121`（遮罩 30%、580px 上限） | `PresetDraftChange`、`RewindStrategy`、presetRef、中文风险提示 | `busy` 禁关；`role=dialog`+`aria-modal`+可访问名；Drawer 宽度 → `comp.drawer.maxWidth`；`WorkspaceShell` 窄屏可切换为模态抽屉 | B1 | axe + 焦点还原 |
| B3 | `fe.popover`、`fe.tooltip`、`fe.toast` | `AgentChatHeaderControls.tsx`（锚定菜单）；`App.tsx:119–126,1368–1383`（单条通知、4.5s 定时） | 运行时菜单内容 | Toast 以 **ID** 管理定时器（修复"同文案定时器提前清除后来消息"，[A] Tier 2 Toast 行）、卸载清理、`aria-live`；Tooltip 不承载唯一信息 | B1 | 并发 toast 与卸载测试 |
| B4 | `fe.chat-composer`（`@ob-foundry/workspace`） | `components/common/ChatComposer.tsx`（215 LOC，L26；L55–103 键盘） | `useUiPreferences`、`send_shortcut` 偏好来源、中文文案、**全局 Escape**（→ 组件作用域） | 受控 textarea、发送/中断、compact、slot；复用 `fe.ime`；局部 Escape 不同时关闭弹层与中断发送（[A] §5 P1a 出口） | v0.1 `fe.ime` | IME 序列测试复用 |
| B5 | `fe.simple-markdown`（`@ob-foundry/workspace/markdown`） | `components/common/SimpleMarkdown.tsx`（1,115 LOC；`sanitizeHref` L57、`SCALES` L743、renderBlocks L865–1086、`SimpleMarkdown` L1088） | `PRESET.md` frontmatter（改为可选 `frontmatter: 'strip'|'ignore'`）、Tailwind 密度类 → token | `sanitizeHref` 危险协议过滤与允许列表；转义管道；未闭合围栏/表格的流式中间态；流式输入时表格延后；React 节点输出（无 `dangerouslySetInnerHTML`） | v0.1 | 长输入/恶意链接/流式快照测试 |
| B6 | `fe.unified-diff-block`（`@ob-foundry/workspace/diff`） | `components/presets/PresetDraftDiffPanel.tsx:148–188`（`UnifiedDiffBlock`，41 行）；`computeUnifiedDiffText` L32（仅预览） | `PresetFileDiff`、修订历史、保存状态 | 文件头/hunk/增删行识别；符号+颜色双编码（`sys.diff.*`）；直接接收服务端 unified 文本；本地算法标注"仅预览，非权威补丁"（≤5 行前瞻） | v0.1 | Showcase 右栏替换；大 diff 实测 |
| B7 | `fe.filter-bar`、`fe.data-table`（分页 + 行选择模型） | `components/reflux/RefluxFilterBar.tsx`（291）；`RefluxTable.tsx`（496，L135–172、L434–496）；`useRefluxData.ts`（搜索防抖 260ms、请求序号丢弃过期响应） | `RefluxFilterParams`、跨筛选选中、回归套件、ZIP 上限 | 受控筛选 + slots；分页参数与选择模型在 workspace，数据加载留调用方；防抖/过期丢弃作为可注入 loader 机制 | v0.1 `fe.table`、`fe.checkbox` | 两种实体类型复用同组件 |
| B8 | `fe.tabs`（roving focus、`aria-selected`） | `components/rules/RulesWorkspace.tsx:180–225`；`components/SettingsView.tsx:395` 附近 | 规则子标签业务 | 区分导航链接与局部 tabs | v0.1 | 键盘测试 |
| B9 | `fe.progress`、`fe.error-card`、`fe.disclosure` | `components/tasks/TaskDetailDrawer.tsx:1068–1077`（progressbar）；`components/tasks/TaskErrorCard.tsx`（665，L147）；`components/ChatWorkspace.tsx:88–122`（`CollapsibleToolTrace`） | 重试/重登/切换 agent 等错误→动作映射 | 只暴露 title/value/detail/action slot | v0.1 | — |
| B10 | `@ob-foundry/client-core` | `api/client.ts`（`ApiError` L92、`ChatStreamError` L102、`requestJson` L139、`streamMessage` L1960）；`api/rsiClient.ts`（`RsiApiError` L41、`rsiFetchJson` L52、`rsiFetchText` L85、`subscribeTaskEvents` L1306） | 全部端点、normalize*、mock 分支、`uiPreferences` 间接 React 依赖 | 见下方契约与保留行为 | 无（孤立包） | Node 无 DOM 环境测试全过 |
| B11 | `fe.event-list` / `fe.transcript`（`@ob-foundry/workspace/transcript`） | `components/tasks/taskFormatters.ts`（`groupTaskEvents` L448、`extractRunProgress` L117）；`TaskDetailDrawer.tsx`（seq Map + rAF 合并、初始展开 50）；`ChatWorkspace.tsx`（728，L124） | 任务状态映射、重试、产物类型 | 首 seq 稳定 key；同 run/item 连续 delta 保序；rAF 批量；先测后决定虚拟化（[A] §5-4） | B10（经消费应用适配，**不**直接依赖） | 重复/乱序/长文本/跨 run fixture |

**B10 `@ob-foundry/client-core` 契约草案**

```ts
export interface HttpClientOptions { baseUrl: string; fetch?: typeof globalThis.fetch; headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>) }
export class HttpError extends Error { readonly status: number; readonly code?: string; readonly details?: unknown; readonly rawBody?: string }
export interface HttpClient {
  json<T>(path: string, init?: RequestInit): Promise<T>;   // 204/空 body ⇒ undefined；非 JSON 错误体 ⇒ HttpError.rawBody
  text(path: string, init?: RequestInit): Promise<string>; // 兼容 JSON 包装的文本
}
export function createHttpClient(options: HttpClientOptions): HttpClient;
export interface SseFrame { event?: string; data: string; id?: string; retry?: number }
export function decodeSse(body: ReadableStream<Uint8Array>, options?: { signal?: AbortSignal }): AsyncIterable<SseFrame>;
export interface SubscribeOptions {
  url: string; client?: HttpClientOptions; cursor?: string | null;              // GET + `after` 查询参数 + `Last-Event-ID`
  backoff?: { initialMs?: number; factor?: number; maxMs?: number; jitter?: number };   // 默认 1200 / 1.8 / 10000 / 0（与源一致）
  isTerminal?(frame: SseFrame): boolean; commitCursor?: 'on-id' | 'on-dispatch';      // 源为 on-id，须显式选择
  onUnexpectedEof?: 'reconnect' | 'close' | 'error'; signal?: AbortSignal;
}
export function subscribe(options: SubscribeOptions): AsyncIterable<SseFrame>;
export function postStream(url: string, body: unknown, options?: { client?: HttpClientOptions; signal?: AbortSignal; isDone?(f: SseFrame): boolean }): AsyncIterable<SseFrame>;   // 永不自动重放
```

保留与修正：(1) `Headers` 对象与调用方 `init.headers` 正确合并（修复源 `requestJson` 末尾展开覆盖已合并 headers，[A] §5-3）；(2) 跨 chunk UTF-8、CRLF、多行 `data`、尾帧无空行、坏 JSON 帧不终止流；(3) POST 流：`done`/`interrupted` 完成协议由 `isDone` 注入，早 EOF 抛错，`finally` 中 `reader.cancel()` 释放；**不实现**源中的"404 降级一次普通发送"（属应用策略，写入迁移说明）；(4) GET 订阅：连接成功重置退避；正常 EOF 是否视为关闭由 `onUnexpectedEof` 显式决定（源默认 closed）；(5) 调用方 `signal` 中止后无回调、无重连；(6) 包内零 React、零 DOM 专有 API（`ReadableStream`/`TextDecoder`/`fetch` 之外）。

---

## 11. 一致性自检（本计划 ↔ RFC）

| 检查 | 结果 |
|---|---|
| 包名与入口 | RFC §3.2 ↔ 本计划 §3：`@ob-foundry/{tokens,ui,workspace}`，`workspace/keyboard` 子路径，client-core 为 1b |
| v0.1 条目 | RFC §8 D3 Recommended ↔ 本计划 §1 表：14 个条目，4 个 extracted（`fe.safe-image`、`fe.resizable-split`、`fe.ime`、`fe.activity-rail`） |
| CSS 变量命名 | RFC T3 全路径 `--ob-sys-*` / `--ob-comp-*` ↔ §3.1 `cssVarName`、W1a 产物 |
| 主题作用域 | RFC §2.5 ↔ W1a 验证项、W2e 断言 |
| Lint 规则 ID | RFC §2.6 ↔ W1b 负例 N01–N05、N09、N15a–d |
| Registry schema 修订 | RFC §3.5 ↔ W1c 实现第 1 条与反例 |
| 端点与 MIME | RFC §4.3 ↔ W4a 生成清单、W4b checks |
| 构建 DAG | RFC §5.2 ↔ M0 `turbo.json` 第 2 条、W4b determinism |
| 后端预留 | RFC §3.4 ↔ M0 `packages/backend/*/README.md`、W1c `be.example-queue`（unlisted） |
| CLI | RFC D4：v0.1 不交付；本计划无 `tooling/cli` 工作流，M5 回放脚本为 v0.1.1 CLI 的基础 |
