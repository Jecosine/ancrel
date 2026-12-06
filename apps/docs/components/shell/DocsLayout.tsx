import type { ReactNode } from 'react'
import type { Node } from 'fumadocs-core/page-tree'
import { getNavigation } from '@/lib/navigation'
import { docHref, release, releaseHref } from '@/lib/paths'
import { Shell, type Section } from './Shell'

function containsCurrent(node: Node, current?: string): boolean {
  if (node.type === 'folder') return node.children.some(child => containsCurrent(child, current))
  return node.type === 'page' && node.url + '/' === current
}

function countPages(nodes: Node[]): number {
  return nodes.reduce((total, node) => total + (node.type === 'page' ? 1
    : node.type === 'folder' ? countPages(node.children) : 0), 0)
}

function Tree({ nodes, current }: { nodes: Node[]; current?: string }) {
  return <ul>{nodes.map(node => {
    if (node.type === 'folder') return <li key={node.$id ?? String(node.name)}>
      <details open={node.defaultOpen || containsCurrent(node, current)}><summary data-count={countPages(node.children) || undefined}>{node.name}</summary>
        <Tree nodes={node.children} current={current} /></details></li>
    if (node.type !== 'page') return null
    const href = node.url + '/'
    return <li key={href}><a href={href} aria-current={href === current ? 'page' : undefined}>{node.name}</a></li>
  })}</ul>
}

export function DocsLayout({ children, inspector, section = 'Docs', slug, sidebar }: {
  children: ReactNode; inspector?: ReactNode; section?: Section; slug?: string; sidebar?: ReactNode
}) {
  return <Shell section={section} sidebar={sidebar ?? <nav className="ac-docs-sidebar" aria-label="Page tree">
    <h2 className="ac-docs-label">Documentation</h2><a href={releaseHref()} aria-current={slug === 'index' ? 'page' : undefined}>Overview</a>
    <a href={releaseHref('docs/catalog/')} aria-current={section === 'Catalog' ? 'page' : undefined}>Catalog</a>
    <Tree nodes={getNavigation().children} current={slug ? docHref(slug) : undefined} /></nav>}
    inspector={<div className="ac-docs-inspector"><h2 className="ac-docs-label">Inspector</h2>{inspector ?? <>
      <dl><dt>Release</dt><dd>{release}</dd></dl><a href={releaseHref('registry.json')}>Registry JSON</a></>}</div>}>
    {children}
  </Shell>
}

export default DocsLayout
