import { cache } from 'react'
import { loader, type VirtualFile } from 'fumadocs-core/source'
import type { Node } from 'fumadocs-core/page-tree'
import { getReleaseModel, itemName } from './release'
import { getDocument } from './source'
import { docHref, releaseHref } from './paths'

const concepts = ['rsi-architecture', 'architecture', 'cli']
const packages = ['tokens', 'ui', 'workspace', 'client-core', 'flow', 'math']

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
  folder('frontend/tokens/', 'Tokens')
  folder('frontend/ui/', 'UI')
  folder('frontend/workspace/', 'Workspace')
  folder('frontend/client-core/', 'Client Core')
  folder('frontend/flow/', 'Flow')
  folder('frontend/math/', 'Math')
  folder('guides/', 'Guides')
  folder('recipes/', 'Recipes', false, [
    'settings-device-panel', 'companion-sidebar', 'engineering-workbench', 'editorial-teaching-card',
    'anchored-side-chat', '...',
  ])
  folder('backend/', 'Backend', true, ['runtime', 'rsi'])
  folder('backend/runtime/', 'Runtime')
  folder('backend/rsi/', 'RSI Engine & Templates')
  folder('archive/', 'Archive', false, ['adr', 'rfc'])
  folder('archive/adr/', 'Architecture Decisions')
  folder('archive/rfc/', 'Design Proposals')

  for (const page of nav) {
    if (page.slug === 'index') continue
    const item = page.itemId && byId.get(page.itemId)
    const slugs = page.slug.split('/')
    let folder = slugs.slice(0, -1).join('/')
    if (item && item.layer === 'frontend') folder = 'frontend/' + item.package.name.replace(/^@ancrel\//, '')
    else if (item && item.layer === 'backend') folder = item.id === 'be.task-runtime' ? 'backend/runtime' : 'backend/rsi'
    else if (folder === 'guides' && concepts.includes(slugs[1])) folder = 'start'
    else if (page.status === 'archived') folder = 'archive/' + folder
    // Virtual file paths organize the sidebar. Explicit slugs retain the published URLs.
    files.push({ type: 'page', path: folder + '/' + slugs.at(-1) + '.mdx', slugs,
      data: { title: item ? itemName(item) : getDocument(page).title } })
  }
  return loader({ baseUrl: releaseHref('docs'), source: { files } }).pageTree
})

export interface Crumb { name: string; href?: string }

/** The full path to a page through the navigation tree, e.g. Documentation / Frontend / UI / Button. */
export function getBreadcrumb(slug: string): Crumb[] {
  const tree = getNavigation()
  const target = docHref(slug)
  const trail: Crumb[] = []
  const walk = (nodes: Node[], ancestors: Crumb[]): boolean => {
    for (const node of nodes) {
      if (node.type === 'page') {
        if (node.url + '/' !== target) continue
        trail.push(...ancestors, { name: String(node.name) })
        return true
      }
      if (node.type === 'folder' && walk(node.children, [...ancestors, { name: String(node.name) }])) return true
    }
    return false
  }
  walk(tree.children, [{ name: String(tree.name), href: releaseHref() }])
  return trail
}
