import * as React from 'react'

interface FieldControl {
  id: string
  describedBy?: string
  invalid: boolean
  required?: boolean
}

export const FieldContext = React.createContext<FieldControl | null>(null)

type ControlAttributes = Pick<React.InputHTMLAttributes<HTMLInputElement>,
  'id' | 'required' | 'aria-describedby' | 'aria-invalid'> & { invalid?: boolean }

export function useFieldControl(props: ControlAttributes) {
  const field = React.useContext(FieldContext)
  return {
    id: field?.id ?? props.id,
    required: field?.required || props.required,
    'aria-invalid': field?.invalid || props.invalid || props['aria-invalid'],
    'aria-describedby': [props['aria-describedby'], field?.describedBy].filter(Boolean).join(' ') || undefined,
  }
}
