import type { ReactNode } from 'react'

export interface FilterBarProps {
  value: string
  onValueChange(value: string): void
  label: string
  placeholder?: string
  filters?: ReactNode
  actions?: ReactNode
  className?: string
}

export interface ResponsiveFilterBarProps extends FilterBarProps {
  /** @default wrap */
  narrowMode?: 'wrap' | 'sheet'
  activeChips?: ReactNode
  /** @default Filters */
  filterButtonLabel?: string
}
