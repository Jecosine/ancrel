import type { HTMLAttributes, ReactNode } from 'react'

export interface SegmentedControlOption<T extends string = string> {
  value: T
  label: ReactNode
  /** Decorative icon before the label. It is hidden from assistive technology. */
  icon?: ReactNode
  disabled?: boolean
}

export interface SegmentedControlProps<T extends string = string>
  extends Omit<HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange' | 'children' | 'role'> {
  options: readonly SegmentedControlOption<T>[]
  value?: T
  defaultValue?: T
  onValueChange?(value: T): void
  size?: 'sm' | 'md'
  fullWidth?: boolean
}
