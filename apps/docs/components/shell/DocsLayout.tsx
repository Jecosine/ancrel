import type { ReactNode } from 'react'
import type { Node } from 'fumadocs-core/page-tree'
import { getNavigation } from '@/lib/navigation'
import { docHref, release, releaseHref } from '@/lib/paths'
import { Shell, type Section } from './Shell'

function Tree({ nodes, current }: { nodes: Node[]; current?: string }) {
  return <ul>{nodes.map(node => {
    if (node.type === 'folder') return <li key={node.$id ?? String(node.name)}>
      <details open={node.children.some(child => child.type === 'page' && child.url + '/' === current) ||
        ['start', 'frontend', 'backend'].includes(String(node.name).toLowerCase())}><summary>{['Adr', 'Rfc'].includes(String(node.name)) ? String(node.name).toUpperCase() : node.name}</summary>
        <Tree nodes={node.children} current={current} /></details></li>
    if (node.type !== 'page') return null
    const href = node.url.replace(/\/?$/, '/')
    return <li key={href}><a href={href} aria-current={href === current ? 'page' : undefined}>{node.name}</a></li>
  })}</ul>
}

export function DocsLayout({ children, inspector, section = 'Docs', slug, sidebar }: {
  children: ReactNode; inspector?: ReactNode; section?: Section; slug?: string; sidebar?: ReactNode
}) {
  const tree = getNavigation()
  const groups = ['start', 'frontend', 'backend', 'guides', 'recipes', 'adr', 'rfc']
  const nodes = [...tree.children].sort((a, b) => groups.indexOf(String(a.name).toLowerCase()) - groups.indexOf(String(b.name).toLowerCase()))
  return <Shell section={section} sidebar={sidebar ?? <nav className="ac-docs-sidebar" aria-label="Page tree">
    <h2 className="ac-docs-label">Documentation</h2><a href={releaseHref()} aria-current={slug === 'index' ? 'page' : undefined}>Overview</a>
    <a href={releaseHref('docs/catalog/')} aria-current={section === 'Catalog' ? 'page' : undefined}>Catalog</a>
    <Tree nodes={nodes} current={slug ? docHref(slug) : undefined} /></nav>}
    inspector={<div className="ac-docs-inspector"><h2 className="ac-docs-label">Inspector</h2>{inspector ?? <>
      <dl><dt>Release</dt><dd>{release}</dd></dl><a href={releaseHref('registry.json')}>Registry JSON</a></>}</div>}>
    {children}
  </Shell>
}

export default DocsLayout
