import type { ReactNode, ButtonHTMLAttributes } from 'react'
import type { ControlSize } from '../button/types.js'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style' | 'children'> {
  'aria-label': string
  icon: ReactNode
  variant?: 'ghost' | 'secondary' | 'soft' | 'primary'
  /** Colour role of a `soft` or `primary` icon button. `primary` neutral is monochrome; `accent` is the brand accent. */
  tone?: 'neutral' | 'accent'
  /** `circle` makes a round button, such as a send or settings control. Defaults to `rounded`. */
  shape?: 'rounded' | 'circle'
  size?: ControlSize
  pressed?: boolean
}
