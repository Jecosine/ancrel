import * as React from 'react'
import type { ButtonProps } from './types.js'

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(() => null)
Button.displayName = 'Button'
