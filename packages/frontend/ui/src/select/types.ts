import type { SelectHTMLAttributes } from 'react'
import type { ControlSize } from '../button/types.js'

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'style'> {
  size?: ControlSize
  invalid?: boolean
  options?: ReadonlyArray<{ value: string; label: string; disabled?: boolean }>
  placeholder?: string
}
