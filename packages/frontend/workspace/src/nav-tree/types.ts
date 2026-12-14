import type * as React from 'react'
import type { ReactElement, ReactNode } from 'react'

export type NavTreeCountVisibility = 'collapsed' | 'always' | 'never'

export interface NavTreeLeafNode {
  id: string
  label: ReactNode
  href?: string
  icon?: ReactNode
  active?: boolean
  disabled?: boolean
  children?: undefined
}

export interface NavTreeGroupNode {
  id: string
  label: ReactNode
  icon?: ReactNode
  count?: number
  defaultOpen?: boolean
  open?: boolean
  children: readonly NavTreeNode[]
}

export type NavTreeNode = NavTreeLeafNode | NavTreeGroupNode

export interface NavTreeLinkProps {
  href: string
  className: string
  children: ReactNode
  'aria-current'?: 'page'
  onClick?: React.MouseEventHandler<HTMLAnchorElement>
}

export interface NavTreeProps {
  'aria-label'?: string
  heading?: ReactNode
  nodes: readonly NavTreeNode[]
  activeId?: string | null
  revealActive?: boolean
  /** When supplied, owns expansion for all groups, including nodes with open set. */
  expandedIds?: readonly string[]
  defaultExpandedIds?: readonly string[]
  onExpandedChange?(id: string, open: boolean): void
  onSelect?(id: string, event: React.MouseEvent<HTMLElement>): void
  /** @default 'collapsed' */
  countVisibility?: NavTreeCountVisibility
  renderLink?(props: NavTreeLinkProps, node: NavTreeLeafNode): ReactElement
  className?: string
}
