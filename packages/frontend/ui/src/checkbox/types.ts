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
}
