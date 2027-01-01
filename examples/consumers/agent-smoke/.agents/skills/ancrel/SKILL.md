---
name: ancrel
description: 为应用选择与锁文件版本一致的 Ancrel 组件、设计令牌和后端接口，并验证接入结果。
---

# Ancrel 接入指南

## 先选择产品外观

构建任何应用界面前，先声明宿主的 `(data-appearance, data-density, data-accent)`，再查看对应版本 `docs/recipes/` 下的样板。

- 高密度工程工作台采用 `crisp + comfortable + mono`，参考 `engineering-workbench`。
- 设置弹层、助手侧栏、语音与聊天助手、阅读教学界面采用 `soft + spacious + <品牌强调色>`，分别参考 `settings-device-panel`、`companion-sidebar` 和 `editorial-teaching-card`。

用 `SegmentedControl` 切换视图，`ChoiceGroup` 并排选择，`Slider` 调整数值，`Button variant="soft"` 承载操作。不要堆叠带边框的次级按钮来模拟选择器。

`soft` 外观下，`Select` 与 `TextInput` 是无边框的柔底填充，暗色下搭配强调色会带极淡的底色。任务与设置行用 `Checkbox shape="circle"`，语速等单行数值用 `Slider layout="inline"`，主操作用 `Button variant="primary" tone="accent"`，状态类操作用 `variant="soft" tone="warning"`。

## 模型与服务商

从 `@ancrel/workspace/model` 按需导入 ModelPicker、ProviderConnectionTester、ProviderConfigForm、ProviderManager 或 ModelRoleMatrix。另加载 `@ancrel/workspace/model/styles.css`。按 [公开记录格式](https://ancrel.prts.dev/v/0.14.0/schemas/model-provider.v1.json) 校验公开记录，Python 使用 `ancrel_rsi_evolution.model_provider`。由宿主注入传输层，密钥只通过 BindDraft 在测试或保存时读取一次。不要将密钥写入配置、日志或本地存储。

## 选择条目

v0.14.0 目录包含 57 项前端组件与原语（`fe.*`）和 6 项后端运行时与演化模块（`be.*`），共 63 项。`@ancrel/tokens` 使用 `0.9.0`，`@ancrel/ui` 使用 `0.9.0`，`@ancrel/workspace` 使用 `0.9.0`，`@ancrel/client-core` 使用 `0.3.0`，`@ancrel/math` 使用 `0.2.4`，`@ancrel/flow` 使用 `0.1.0`，共享图标包 `@ancrel/icons` 使用 `0.1.0`。如果页面需要显示公式，可选用 `fe.math`。从 `@ancrel/math` 导入 `MathExpr` 和 `validateLatex`，并加载 `@ancrel/math/styles.css`。字体随包提供。需要阶段化流程图时可选用 `fe.flow`（`@ancrel/flow` 与 `@ancrel/flow/core`），并加载 `@ancrel/flow/styles.css`。

1. 从应用的 `.ancrel.json` 读取 `origin`（或 `catalogBase`）和 `release`。从 `pnpm-lock.yaml` 读取当前项目实际使用的 npm 版本，或从 `uv.lock` 读取当前环境的 Python 包版本。核对配置指定的版本。同一目录可以收录不同版本的包，保留项目指定的版本。
2. 获取 `<catalogBase>/v/<release>/registry.json`，核对索引中的 `release` 和 `baseUrl`。按功能、所在层、包名和稳定性选择条目。机器查询使用索引和条目接口，概览见同一版本的 `llms.txt`。
3. 以 `baseUrl` 为基准访问条目的 `href`（`registry/<id>.json`）。先计算下载字节的 SHA-256，与索引的 `sha256` 小写十六进制值核对，再解析 JSON。核对条目 ID、`package.name` 和 `package.version`，确认与索引和锁文件一致。从同一版本读取 `docs`（`raw/<section>/<slug>.md`）和选定的 `examples[].entry`，比对示例文件与 `examples[].code`。
4. 使用前端条目时，按示例从公开入口导入，遵循 `constraints` 和 `antiPatterns`。调整样式可查 `tokenDependencies` 及主题、密度及强调色的设计值。使用后端条目时，从同一目录读取 `api.contractRef`。例如，`registry/be.rsi-studio-template.json` 指向 `raw/backend/rsi-studio-template.md` 和 `schemas/cli-envelope.v1.json`。核对 `uv.lock` 中的包名和版本，运行 `uv sync --locked`，再按 `api.entrypoint` 和示例命令使用。
5. 运行应用的类型检查、代码检查和相关测试，前端核对设计令牌，后端核对数据格式。记录条目 ID、包版本和检查结果。如果找不到条目、摘要不同或版本不符，停止接入，并按文末格式说明原因。自动执行时，目录与锁文件版本不匹配返回退出码 2。

## 选择后端包

| 目录条目 | 用途 |
| --- | --- |
| `be.task-runtime` | 恢复单机任务，按游标续读事件流。 |
| `be.rsi-kernel` | 按修订版本关联草稿、评估、审批和可恢复的写入。外部读写期间释放数据库写锁。要求容器隔离时，容器不可用便停止执行。 |
| `be.rsi-evolution` | 在预算内搜索，先检查硬约束，再评估候选。通过盲测比较结果，用 Pareto 前沿或 MAP-Elites 网格保留候选。 |
| `be.research-workflow` | 在单一 WAL 事务内管理研究预算账本、审批失效、引用锚点追踪、偏好路由与共享宿主组合层（`experimental`）。 |
| `be.rsi-studio-template` | 通过 HTTP 或命令行运行提示词实验，在封存的合成样本上比较四种策略。 |
| `be.rsi-solver-starter` | 调整合成排程示例和独立的可行性检查，也可通过命令行接入 Rust 或 C++ 求解器。 |

## 用命令行查询

请求文档页时可发送 `Accept: text/markdown` 获取 Markdown。安装了同版 `@ancrel/cli` 的项目还可以运行以下命令。只需查询时也可以直接使用上述 HTTP 接口。

```sh
ancrel list --layer frontend --json
ancrel list --layer backend --json
ancrel show be.rsi-studio-template --json
ancrel show fe.math --json
ancrel tokens comp.drawer --theme light --json
ancrel check --project . --json
```

读取 `ancrel.cli.v1` 返回结果中的诊断信息。退出码 0 表示成功，1 表示用法、查询或合规检查有误，2 表示配置、版本、可用性或完整性有问题。断网时可通过 `--release-dir` 指定本地目录，也可在联网时先用 `show` 获取条目，再用 `--offline` 读取。记录核验过的版本和诊断代码。

## 维护前端界面时

按完整任务选择 `WorkspaceShell` 的 `preset: 'workbench' | 'studio' | 'editorial'`。默认 `workbench` 用于筛选记录、对照差异，`studio` 用于编辑与审批，`editorial` 用于阅读和查阅目录。预设同时决定宽屏与窄屏的布局。打开侧层和跨越断点时主区保持挂载。只有切换文档等确需重置的操作才更改 React `key`。封装时直接使用 `WorkspaceShellProps` 或 `React.ComponentProps<typeof WorkspaceShell>`。

| 任务 | 条目与公开入口 |
| --- | --- |
| 排列表单和工具栏 | `fe.layout` 从 `@ancrel/ui` 导入 `Stack`、`Inline`、`Grid`、`Surface`、`Divider`、`ActionBar` 和 `FieldGroup`。 |
| 展示命令和复制原文 | `fe.code-block` 从 `@ancrel/ui` 导入 `CodeBlock`、`CopyButton` 或 `useClipboard`。 |
| 提供默认动作和备选操作 | `fe.split-button` 从 `@ancrel/ui` 导入 `SplitButton`，请求期间设置 `busy`。 |
| 对照说明与源码 | `fe.steps` 从 `@ancrel/ui` 导入 `Steps` 和 `Step`，用 `layout="split"` 配合 `aside`。 |
| 在栏目之间导航 | `fe.domain-bar` 从 `@ancrel/workspace` 导入 `DomainBar`，放入 `domainBar`。分组目录用 `NavTree`。 |
| 定位当前章节 | `fe.page-outline` 从 `@ancrel/workspace` 导入 `PageOutline` 或 `useScrollSpy`，让 `scrollRoot` 指向实际滚动的主区。 |
| 展示版本、状态和导入语句 | `fe.metadata-strip` 从 `@ancrel/workspace` 导入 `MetadataStrip`，摘要放入 `inlineProperties`。 |
| 切换预览和源码 | `fe.showcase-stage` 只从 `@ancrel/workspace/showcase` 导入 `ShowcaseStage`，分别传 `children` 和 `code`。 |

1. 在入口依次加载令牌、UI 和工作台样式。用 `data-theme` 和 `data-density` 检查明暗主题和各档密度。保留焦点环和命中区域令牌，触控目标至少 44 × 44 CSS px，触控输入字号至少 16 CSS px。
2. 核对 `DrawerProps.side` 的左、右、底部三种取值，用 `closeLabel` 标明关闭动作。依次测试键盘打开、Escape 关闭和焦点返回。
3. 在 1280×800 和 390×844 下用同一份数据复测。输入草稿、滚动正文、打开侧层、跨过断点，再核对草稿和阅读位置。记录仍被遮挡或无法触达的操作。

## 报告无法接入的原因

保留以下字段名，便于调用方读取。

```text
Ancrel gap report
Reason: <no matching item | release/lockfile mismatch | integrity mismatch | unavailable data>
Requested capability or item ID: <request>
Snapshot: <catalogBase>/v/<release>/
Installed versions: <package and exact lockfile version, or missing>
Evidence: <searched IDs, HTTP status, expected/actual digest or version>
Needed from maintainer: <missing contract or version decision>
```
