import type { ReactNode, ButtonHTMLAttributes } from 'react'

export type ControlSize = 'sm' | 'md'
export type ButtonTone = 'neutral' | 'accent' | 'warning'

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'> {
  /** `soft` is a borderless tonal button. Its colour comes from `tone`. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
  /**
   * Colour role. `soft` takes `neutral` (grey fill), `accent` (the accent tint) or `warning` (amber status tint).
   * `primary` takes `neutral` (monochrome, the default) or `accent` (solid brand accent). Other variants ignore it.
   */
  tone?: ButtonTone
  /** Stretch to the full width of the container. */
  fullWidth?: boolean
  size?: ControlSize
  loading?: boolean
  loadingLabel?: string
  leadingIcon?: ReactNode
  trailingIcon?: ReactNode
}
