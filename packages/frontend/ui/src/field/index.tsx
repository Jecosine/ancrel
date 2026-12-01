import * as React from 'react'
import type { FieldProps } from './types.js'

export const Field = React.forwardRef<HTMLDivElement, FieldProps>(() => null)
Field.displayName = 'Field'
