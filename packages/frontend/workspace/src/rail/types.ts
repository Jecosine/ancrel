import type * as React from 'react'
import type { ReactElement, ReactNode } from 'react'

export interface ActivityRailItem {
  id: string
  label: string
  icon: ReactNode
  href?: string
  badge?: number | 'dot'
  disabled?: boolean
}

export interface ActivityRailProps {
  'aria-label': string
  items: readonly ActivityRailItem[]
  selectedId?: string | null
  onSelect?(id: string, event: React.MouseEvent | React.KeyboardEvent): void
  footer?: ReactNode
  showLabels?: boolean
  renderLink?(props: {
    href: string
    className: string
    children: ReactNode
    'aria-current'?: 'page'
    tabIndex: number
    onKeyDown: React.KeyboardEventHandler
  }): ReactElement
  formatBadgeLabel?(item: ActivityRailItem): string
}
