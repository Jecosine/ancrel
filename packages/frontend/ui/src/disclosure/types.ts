import type { ReactNode } from 'react'

export interface DisclosureProps {
  summary: ReactNode
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?(open: boolean): void
  children?: ReactNode
  className?: string
}
