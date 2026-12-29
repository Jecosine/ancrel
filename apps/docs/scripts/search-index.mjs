import { resolveReleaseVersion } from '../../../tooling/catalog/release.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { insert, save } from '@orama/orama'
import { createSearchIndex } from '../lib/search.mjs'
import { readContent } from '../lib/content.mjs'

const root = resolve('../..')
const release = resolveReleaseVersion()
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const model = JSON.parse(read('.release/' + release + '/model.json'))
const db = createSearchIndex()
const aliases = {
  'be.task-runtime': '任务运行时 租约 cursor resume task runtime',
  'be.rsi-kernel': '内核 审批 写回 RSI kernel',
  'be.rsi-evolution': '进化引擎 盲测 预算 Pareto MAP-Elites',
  'be.research-workflow': '研究工作流 引用锚点 偏好路由 预算账本 审批 research workflow ledger',
  'be.rsi-solver-starter': '求解器 排程 组合优化 Solver Starter',
  'be.rsi-studio-template': '工作室模板 提示词 Prompt Studio template',
  'fe.work-dispatch-tree': '工作调度树 任务进度 执行追踪 时间线 LiveStepTicker ExecutionTracePanel TraceTimeline',
  'fe.collapsible-split': '可折叠分栏 调整大小 分隔条 持久化 PersistedCollapsibleSplit',
  'fe.scope-policy-matrix': '作用域策略矩阵 订阅 继承 覆盖 事件解析 PolicyResolutionList',
  'fe.activity-rail': '活动栏 导航栏', 'fe.badge': '徽标 标签', 'fe.button': '按钮',
  'fe.checkbox': '复选框', 'fe.field': '字段 输入框', 'fe.layout': '布局 栈 网格 面板 分隔线 操作栏 字段分组', 'fe.icon-button': '图标按钮',
  'fe.ime': '输入法 键盘', 'fe.nav-tree': '导航树 目录树 侧栏树', 'fe.resizable-split': '分栏 可调整大小 分隔器',
  'fe.choice-group': '块级选择 单选 多选', 'fe.segmented-control': '分段切换', 'fe.slider': '数值滑块 语速',
  'fe.region-overlay': '区域标注 图片对照 编号 连线 放大范围 SVG',
  'fe.flow': '流程图 阶段有向无环图 子图展开 正交连线 贝塞尔连线 DAG StageFlowCanvas',
  'fe.safe-image': '图片', 'fe.select': '选择器 下拉框', 'fe.status-badge': '状态徽标',
  'fe.overlay': '浮层 门户', 'fe.dialog': '对话框 弹窗', 'fe.drawer': '抽屉 侧栏',
  'fe.popover': '弹出面板', 'fe.tooltip': '工具提示', 'fe.toast': '通知 消息提示',
  'fe.tabs': '选项卡 标签页', 'fe.progress': '进度条', 'fe.error-card': '错误卡片',
  'fe.disclosure': '折叠 展开', 'fe.chat-composer': '聊天输入框', 'fe.simple-markdown': '标记文本 渲染',
  'fe.unified-diff-block': '统一差异 补丁 文件比较', 'fe.filter-bar': '筛选栏', 'fe.data-table': '数据表 分页',
  'fe.event-list': '事件列表', 'fe.transcript': '对话记录', 'fe.client-core': '客户端 事件流 网络请求',
  'fe.table': '表格', 'fe.tokens': '设计令牌 主题 密度', 'fe.workspace-shell': '工作台 外壳',
}
for (const page of model.nav) {
  if (page.status === 'archived') continue
  const content = readContent(read(page.source))
  const item = model.items.find(item => item.id === page.itemId)
  const title = item?.api.symbol ?? content.title
  const terms = [title, item?.id, ...item?.api.symbols ?? [], aliases[page.itemId] ?? '', page.slug].join(' ')
  const text = [content.description, item?.summary, content.body.replace(/`frontend\/src\/[^`]+`/g, '').replace(/```[\s\S]*?```/g, '')].join(' ')
  insert(db, { id: page.slug, title, terms: terms.toLowerCase(), text: text.toLowerCase(),
    url: '/v/' + release + '/' + (page.slug === 'index' ? '' : 'docs/' + page.slug + '/') })
}
mkdirSync('public', { recursive: true })
writeFileSync('public/search-index.json', JSON.stringify(save(db)))
