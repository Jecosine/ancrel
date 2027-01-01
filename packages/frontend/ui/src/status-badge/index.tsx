import * as React from 'react'
import { AlertCircle, AlertTriangle, Check, CircleDot, Info } from '@ancrel/icons'
import type { Status, StatusBadgeProps } from './types.js'

const glyphs: Record<Status, React.ReactNode> = {
  success: <Check />,
  warning: <AlertTriangle />,
  danger: <AlertCircle />,
  info: <Info />,
  neutral: <CircleDot />,
}

export const StatusBadge = React.forwardRef<HTMLSpanElement, StatusBadgeProps>(function StatusBadge(
  { status, label, icon, className, ...props },
  ref,
) {
  return (
    <span
      {...props}
      ref={ref}
      className={className ? `ac-StatusBadge ${className}` : 'ac-StatusBadge'}
      data-ac="StatusBadge"
      data-status={status}
    >
      <span data-slot="icon" aria-hidden="true">
        {icon ?? glyphs[status]}
      </span>
      <span>{label}</span>
    </span>
  )
})
