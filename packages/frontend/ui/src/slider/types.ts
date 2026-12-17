import type { InputHTMLAttributes, ReactNode } from 'react'

export interface SliderProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'style' | 'size'> {
  value?: number
  defaultValue?: number
  onValueChange?(value: number): void
  min?: number
  max?: number
  step?: number
  /** Visible label. Without it, pass `aria-label` or `aria-labelledby`. */
  label?: ReactNode
  /** Formats the readout and the `aria-valuetext`, for example `n => n.toFixed(2) + '×'`. */
  formatValue?(value: number): string
  /** A fixed readout that replaces the formatted value. */
  valueLabel?: ReactNode
  /** Show the value readout next to the label. Defaults to `false`. */
  showValue?: boolean
  /** `stacked` puts the label and readout above the track. `inline` is one row: label, track, readout. Defaults to `stacked`. */
  layout?: 'stacked' | 'inline'
}
