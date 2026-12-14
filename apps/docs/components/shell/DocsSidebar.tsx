'use client'

import { NavTree, type NavTreeNode } from '@ancrel/workspace'

export interface DocsTreeData {
  id: string
  label: string
  href?: string
  count?: number
  defaultOpen?: boolean
  children?: DocsTreeData[]
}

const overviewIcon = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="2.5" y="2.5" width="11" height="11" rx="2.25" />
    <path d="M2.5 6.25h11M6.25 6.25v7.25" />
  </svg>
)

const catalogIcon = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
    strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <rect x="2.5" y="2.5" width="4.25" height="4.25" rx="1" />
    <rect x="9.25" y="2.5" width="4.25" height="4.25" rx="1" />
    <rect x="2.5" y="9.25" width="4.25" height="4.25" rx="1" />
    <rect x="9.25" y="9.25" width="4.25" height="4.25" rx="1" />
  </svg>
)

function toNodes(entries: readonly DocsTreeData[]): NavTreeNode[] {
  return entries.map(entry => entry.children
    ? {
        id: entry.id,
        label: entry.label,
        count: entry.count,
        defaultOpen: entry.defaultOpen,
        children: toNodes(entry.children),
      }
    : {
        id: entry.id,
        label: entry.label,
        href: entry.href,
      })
}

export function DocsSidebar({
  overviewHref,
  catalogHref,
  isOverview,
  isCatalog,
  activeHref,
  entries,
}: {
  overviewHref: string
  catalogHref: string
  isOverview: boolean
  isCatalog: boolean
  activeHref?: string
  entries: readonly DocsTreeData[]
}) {
  const nodes: NavTreeNode[] = [
    { id: 'overview', label: 'Overview', href: overviewHref, icon: overviewIcon, active: isOverview },
    { id: 'catalog', label: 'Catalog', href: catalogHref, icon: catalogIcon, active: isCatalog },
    ...toNodes(entries),
  ]
  return <NavTree revealActive aria-label="Page tree" heading="Documentation" nodes={nodes} activeId={activeHref} />
}
