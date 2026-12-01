import type { ReactNode, HTMLAttributes } from 'react'

export type Status = 'success' | 'warning' | 'danger' | 'info' | 'neutral'

export interface StatusBadgeProps extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  status: Status
  label: string
  icon?: ReactNode
}
