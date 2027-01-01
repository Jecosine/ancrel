'use client'

import { LayoutGrid, PanelLeft } from '@ancrel/icons'
import { NavTree, type NavTreeNode } from '@ancrel/workspace'

export interface DocsTreeData {
  id: string
  label: string
  href?: string
  count?: number
  defaultOpen?: boolean
  children?: DocsTreeData[]
}

const overviewIcon = <PanelLeft size={14} />

const catalogIcon = <LayoutGrid size={14} />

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
