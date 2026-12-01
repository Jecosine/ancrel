import * as React from 'react'
import type { BadgeProps } from './types.js'

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(() => null)
Badge.displayName = 'Badge'
