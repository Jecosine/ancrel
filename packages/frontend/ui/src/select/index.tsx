import * as React from 'react'
import type { SelectProps } from './types.js'

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(() => null)
Select.displayName = 'Select'
