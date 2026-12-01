import * as React from 'react'
import type { StatusBadgeProps } from './types.js'

export const StatusBadge = React.forwardRef<HTMLSpanElement, StatusBadgeProps>(() => null)
StatusBadge.displayName = 'StatusBadge'
