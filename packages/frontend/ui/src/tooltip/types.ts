import type { ReactElement, ReactNode } from 'react'

export interface TooltipProps {
  children: ReactElement
  content: ReactNode
  delayMs?: number
  placement?: 'top' | 'bottom' | 'left' | 'right'
}
