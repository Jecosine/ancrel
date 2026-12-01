import * as React from 'react'
import type { TextInputProps } from './types.js'

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(() => null)
TextInput.displayName = 'TextInput'
