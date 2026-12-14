import type { ReactNode } from 'react'
import type { Node } from 'fumadocs-core/page-tree'
import { getNavigation } from '@/lib/navigation'
import { docHref, release, releaseHref } from '@/lib/paths'
import { DocsSidebar, type DocsTreeData } from './DocsSidebar'
import { Shell, type Section } from './Shell'

function countPages(nodes: Node[]): number {
  return nodes.reduce((total, node) => total + (node.type === 'page' ? 1
    : node.type === 'folder' ? countPages(node.children) : 0), 0)
}

function serializeTree(nodes: Node[], prefix = ''): DocsTreeData[] {
  const result: DocsTreeData[] = []
  for (const node of nodes) {
    if (node.type === 'folder') {
      const label = String(node.name)
      const id = node.$id ?? `${prefix}/${label}`
      result.push({
        id,
        label,
        count: countPages(node.children) || undefined,
        defaultOpen: Boolean(node.defaultOpen),
        children: serializeTree(node.children, id),
      })
    } else if (node.type === 'page') {
      const href = node.url + '/'
      result.push({ id: href, label: String(node.name), href })
    }
  }
  return result
}

export function DocsLayout({ children, inspector, section = 'Docs', slug, sidebar }: {
  children: ReactNode; inspector?: ReactNode; section?: Section; slug?: string; sidebar?: ReactNode
}) {
  return <Shell section={section} sidebar={sidebar ?? <DocsSidebar
    overviewHref={releaseHref()}
    catalogHref={releaseHref('docs/catalog/')}
    isOverview={slug === 'index'}
    isCatalog={section === 'Catalog'}
    activeHref={slug && slug !== 'index' ? docHref(slug) : undefined}
    entries={serializeTree(getNavigation().children)} />}
    inspector={<div className="ac-docs-inspector"><h2 className="ac-docs-label">{section === 'Playground' ? 'Playground reference' : 'Inspector'}</h2>{inspector ?? <>
      <dl><dt>Release</dt><dd>{release}</dd></dl><a href={releaseHref('registry.json')}>Registry JSON</a></>}</div>}>
    {children}
  </Shell>
}

export default DocsLayout
