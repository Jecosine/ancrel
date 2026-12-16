import type { ReactNode } from 'react'

export interface FieldProps {
  label: ReactNode
  description?: ReactNode
  error?: ReactNode
  required?: boolean
  /** Rendered on the trailing edge of the label row (e.g. a "Reset" ghost button).
   *  Toggling it on/off never changes the control's width. */
  action?: ReactNode
  children: ReactNode
}
