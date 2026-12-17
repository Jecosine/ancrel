import type { ReactNode, InputHTMLAttributes, ChangeEvent } from 'react'

export interface CheckboxProps
  extends Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'checked' | 'defaultChecked' | 'onChange' | 'style' | 'size'
  > {
  checked?: boolean | 'mixed'
  defaultChecked?: boolean
  onCheckedChange?(next: boolean, event: ChangeEvent<HTMLInputElement>): void
  label?: ReactNode
  /** `square` follows `--ac-sys-checkbox-radius`; `circle` is a round check for task and settings rows. Defaults to `square`. */
  shape?: 'square' | 'circle'
}
