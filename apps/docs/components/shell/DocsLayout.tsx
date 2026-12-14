import type { ReactNode } from 'react'
import type { Node } from 'fumadocs-core/page-tree'
import { getNavigation } from '@/lib/navigation'
import { docHref, releaseHref } from '@/lib/paths'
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

export function DocsLayout({ children, inspector, metadata, section = 'Docs', slug, sidebar }: {
  children: ReactNode; inspector?: ReactNode; metadata?: ReactNode; section?: Section; slug?: string; sidebar?: ReactNode
}) {
  return <Shell metadata={metadata} section={slug?.startsWith('frontend/') ? 'Components'
    : slug?.startsWith('backend/') ? 'Backend' : section} sidebar={sidebar ?? <DocsSidebar
    overviewHref={releaseHref()}
    catalogHref={releaseHref('docs/catalog/')}
    isOverview={slug === 'index'}
    isCatalog={section === 'Catalog'}
    activeHref={slug && slug !== 'index' ? docHref(slug) : undefined}
    entries={serializeTree(getNavigation().children)} />}
    inspector={inspector && <div className="ac-docs-inspector">{inspector}</div>}>
    {children}
  </Shell>
}

export default DocsLayout
