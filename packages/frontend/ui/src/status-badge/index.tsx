import * as React from 'react'
import type { Status, StatusBadgeProps } from './types.js'

const glyphs: Record<Status, React.ReactNode> = {
  success: <path d="m3 8 3 3 7-7" />,
  warning: <><path d="m8 2 6.5 11.5h-13Z" /><path d="M8 6v3m0 2v.15" /></>,
  danger: <path d="m4 4 8 8m0-8-8 8" />,
  info: <><circle cx="8" cy="8" r="6.5" /><path d="M8 7.5v4m0-7v.15" /></>,
  neutral: <circle cx="8" cy="8" r="3" fill="currentColor" stroke="none" />,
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
        {icon ?? (
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
            strokeLinecap="round" strokeLinejoin="round" focusable="false">
            {glyphs[status]}
          </svg>
        )}
      </span>
      <span>{label}</span>
    </span>
  )
})
