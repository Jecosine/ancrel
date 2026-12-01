import type { ReactNode, ButtonHTMLAttributes } from 'react'
import type { ControlSize } from '../button/types.js'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
  'aria-label': string
  icon: ReactNode
  variant?: 'ghost' | 'secondary'
  size?: ControlSize
  pressed?: boolean
}
