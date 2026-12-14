---
name: ancrel
description: 为应用选择与锁文件版本一致的 Ancrel 组件、设计令牌和后端接口，并验证接入结果。
---

## 选择条目

0.4.4 目录有 41 个公开条目，包括 36 项前端功能（`fe.*`）和 5 个 Python 后端包（`be.*`）。如果页面需要显示公式，可选用 `fe.math`。从 `@ancrel/math` 导入 `MathExpr` 和 `validateLatex`，并加载 `@ancrel/math/styles.css`。字体随包提供。

1. 从应用的 `.ancrel.json` 读取 `origin`（或 `catalogBase`）和 `release`。从 `pnpm-lock.yaml` 读取当前项目实际使用的 npm 版本，或从 `uv.lock` 读取当前环境的 Python 包版本。核对配置指定的版本。同一目录可以收录不同版本的包，保留项目指定的版本。
2. 获取 `<catalogBase>/v/<release>/registry.json`，核对索引中的 `release` 和 `baseUrl`。按功能、所在层、包名和稳定性选择条目。机器查询使用索引和条目接口，概览见同一版本的 `llms.txt`。
3. 以 `baseUrl` 为基准访问条目的 `href`（`registry/<id>.json`）。先计算下载字节的 SHA-256，与索引的 `sha256` 小写十六进制值核对，再解析 JSON。核对条目 ID、`package.name` 和 `package.version`，确认与索引和锁文件一致。从同一版本读取 `docs`（`raw/<section>/<slug>.md`）和选定的 `examples[].entry`，比对示例文件与 `examples[].code`。
4. 使用前端条目时，按示例从公开入口导入，遵循 `constraints` 和 `antiPatterns`。调整样式可查 `tokenDependencies` 及两种主题、两种密度的设计值。使用后端条目时，从同一目录读取 `api.contractRef`。例如，`registry/be.rsi-studio-template.json` 指向 `raw/backend/rsi-studio-template.md` 和 `schemas/cli-envelope.v1.json`。核对 `uv.lock` 中的包名和版本，运行 `uv sync --locked`，再按 `api.entrypoint` 和示例命令使用。
5. 运行应用的类型检查、代码检查和相关测试，前端核对设计令牌，后端核对数据格式。记录条目 ID、包版本和检查结果。如果找不到条目、摘要不同或版本不符，停止接入，并按文末格式说明原因。自动执行时，目录与锁文件版本不匹配返回退出码 2。

## 选择后端包

| 目录条目 | 用途 |
| --- | --- |
| `be.task-runtime` | 恢复单机任务，按游标续读事件流。 |
| `be.rsi-kernel` | 按修订版本关联草稿、评估、审批和可恢复的写入。外部读写期间释放数据库写锁。要求容器隔离时，容器不可用便停止执行。 |
| `be.rsi-evolution` | 在预算内搜索，先检查硬约束，再评估候选。通过盲测比较结果，用 Pareto 前沿或 MAP-Elites 网格保留候选。 |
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

普通安装和离线查询无需访问 Mobbin。调整界面结构时，先写清用户的操作和中断位置，再按以下步骤核对。

1. 先查同版目录。筛选记录并对照差异用 `workbench`，边写草稿边审阅用 `studio`，阅读正文并查目录或资料用 `editorial`。已有应用省略 `narrowLayout` 时沿用 `legacy`。
2. 按登记的名称和 ID 查 Mobbin 的壳层导航、数据与差异、对话与审批、文档与示例四组基准，分别查看 Web 和 iOS 原屏。缺少产品、平台或关键状态时分端补搜，记录查询和取舍。
3. 逐项列出改动前后的入口（Anchor Roll Call）。每项在 Web 和 iOS 各引用至少两款不同产品的原屏，写明产品、界面、平台和原屏链接。同一产品多帧只计一次。证据不足时记录缺口，手势和状态保留另做交互测试。
4. 列出保留清单（Preserve List）。保留任务、数据、文案、公开接口、焦点路径、双主题和两种密度。沿用 `--ac-*` 令牌，包括 `--ac-sys-action-focusRing` 和 `--ac-sys-size-hitTarget`。触控目标至少 44 × 44 CSS px，输入字号至少 16 CSS px。
5. 固定数据、密度、滚动位置和操作步骤，在 1280×800 和 390×844、DPR 2 下实拍明暗两套默认与展开状态。随机排列匿名 A/B 图，请独立评审记录入口、选中项、上下文和遮挡。揭盲后附上前后对照图、结论与复测结果。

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
