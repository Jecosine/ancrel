import { cache } from 'react'
import { loader, type VirtualFile } from 'fumadocs-core/source'
import { getReleaseModel, itemName } from './release'
import { getDocument } from './source'
import { releaseHref } from './paths'

const concepts = ['rsi-architecture', 'architecture', 'cli']
const packages = ['tokens', 'ui', 'workspace', 'client-core', 'math']

export const getNavigation = cache(() => {
  const { nav, items } = getReleaseModel()
  const byId = new Map(items.map(item => [item.id, item]))
  const files: VirtualFile[] = []
  function folder(path: string, title: string, defaultOpen = false, pages?: string[]) {
    files.push({ type: 'meta', path: path + 'meta.json', data: { title, defaultOpen, pages } })
  }
  folder('', 'Documentation', true, ['start', 'frontend', 'backend', 'guides', 'recipes', 'archive', '...'])
  folder('start/', 'Start & Concepts', true, ['...', ...concepts])
  folder('frontend/', 'Frontend', true, [...packages, '...'])
  folder('frontend/ui/', 'UI')
  folder('frontend/client-core/', 'Client Core')
  folder('frontend/math/', '数学公式')
  folder('recipes/', '组合配方', false, ['anchored-side-chat', '...'])
  folder('backend/', 'Backend', true, ['runtime', 'rsi'])
  folder('backend/rsi/', 'RSI Engine & Templates')
  folder('archive/', '设计记录（归档）', false, ['adr', 'rfc'])
  folder('archive/adr/', '架构决策')
  folder('archive/rfc/', '设计提案')

  for (const page of nav) {
    if (page.slug === 'index') continue
    const item = page.itemId && byId.get(page.itemId)
    const slugs = page.slug.split('/')
    let folder = slugs.slice(0, -1).join('/')
    if (item && item.layer === 'frontend') folder = 'frontend/' + item.package.name.replace(/^@ancrel\//, '')
    else if (item && item.layer === 'backend') folder = item.id === 'be.task-runtime' ? 'backend/runtime' : 'backend/rsi'
    else if (folder === 'guides' && concepts.includes(slugs[1])) folder = 'start'
    else if (folder === 'adr' || folder === 'rfc') folder = 'archive/' + folder
    // Virtual file paths organize the sidebar. Explicit slugs retain the published URLs.
    files.push({ type: 'page', path: folder + '/' + slugs.at(-1) + '.mdx', slugs,
      data: { title: item ? itemName(item) : getDocument(page).title } })
  }
  return loader({ baseUrl: releaseHref('docs'), source: { files } }).pageTree
})
