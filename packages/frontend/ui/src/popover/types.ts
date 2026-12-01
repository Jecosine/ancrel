import type { ReactElement, ReactNode } from 'react'

export interface PopoverProps {
  trigger: ReactElement
  children: ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?(open: boolean): void
  placement?: 'top' | 'bottom' | 'left' | 'right'
  'aria-label'?: string
  className?: string
}
