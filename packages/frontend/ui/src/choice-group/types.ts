import type { HTMLAttributes, ReactNode } from 'react'

export interface ChoiceOption<T extends string = string> {
  value: T
  label: ReactNode
  /** A second, muted line under the label. It becomes the item's accessible description. */
  description?: ReactNode
  /** Decorative lead-in (icon, emoji, avatar). It is hidden from assistive technology. */
  leading?: ReactNode
  disabled?: boolean
}

interface ChoiceGroupBaseProps<T extends string>
  extends Omit<HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange' | 'children' | 'role'> {
  options: readonly ChoiceOption<T>[]
  /** Equal-width columns, or `auto` to fit as many as the width allows. Defaults to `auto`. */
  columns?: 2 | 3 | 4 | 'auto'
}

/** One choice at a time: a `radiogroup` with a roving tab stop and arrow-key selection. */
export interface ChoiceGroupSingleProps<T extends string = string> extends ChoiceGroupBaseProps<T> {
  type?: 'single'
  value?: T
  defaultValue?: T
  onValueChange?(value: T): void
}

/** Any number of choices: a `group` of toggle buttons (`aria-pressed`). */
export interface ChoiceGroupMultipleProps<T extends string = string> extends ChoiceGroupBaseProps<T> {
  type: 'multiple'
  value?: readonly T[]
  defaultValue?: readonly T[]
  onValueChange?(value: T[]): void
}

export type ChoiceGroupProps<T extends string = string> = ChoiceGroupSingleProps<T> | ChoiceGroupMultipleProps<T>
