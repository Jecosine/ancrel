import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { insert, save } from '@orama/orama'
import { createSearchIndex } from '../lib/search.mjs'
import { readContent } from '../lib/content.mjs'

const root = resolve('../..')
const release = process.env.ANCREL_RELEASE || '0.1.0'
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const model = JSON.parse(read('.release/' + release + '/model.json'))
const db = createSearchIndex()
const aliases = {
  'fe.activity-rail': '活动栏 导航栏', 'fe.badge': '徽标 标签', 'fe.button': '按钮',
  'fe.checkbox': '复选框', 'fe.field': '字段 输入框', 'fe.icon-button': '图标按钮',
  'fe.ime': '输入法 键盘', 'fe.resizable-split': '分栏 可调整大小 分隔器',
  'fe.safe-image': '图片', 'fe.select': '选择器 下拉框', 'fe.status-badge': '状态徽标',
  'fe.table': '表格', 'fe.tokens': '设计令牌 主题 密度', 'fe.workspace-shell': '工作台 外壳',
}
for (const page of model.nav) {
  const content = readContent(read(page.source))
  const item = model.items.find(item => item.id === page.itemId)
  const title = item?.api.symbol ?? content.title
  const terms = [title, item?.id, ...item?.api.symbols ?? [], aliases[page.itemId] ?? '', page.slug].join(' ')
  const text = [content.description, item?.summary, content.body.replace(/```[\s\S]*?```/g, '')].join(' ')
  insert(db, { id: page.slug, title, terms: terms.toLowerCase(), text: text.toLowerCase(),
    url: '/v/' + release + '/' + (page.slug === 'index' ? '' : 'docs/' + page.slug + '/') })
}
mkdirSync('public', { recursive: true })
writeFileSync('public/search-index.json', JSON.stringify(save(db)))
