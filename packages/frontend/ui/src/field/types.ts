import type { ReactNode } from 'react'

export interface FieldProps {
  label: ReactNode
  description?: ReactNode
  error?: ReactNode
  required?: boolean
  children: ReactNode
}
