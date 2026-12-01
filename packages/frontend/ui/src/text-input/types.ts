import type { ReactNode, InputHTMLAttributes } from 'react'
import type { ControlSize } from '../button/types.js'

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'style'> {
  size?: ControlSize
  invalid?: boolean
  leading?: ReactNode
  trailing?: ReactNode
}
