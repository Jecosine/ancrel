import * as React from 'react'
import type { BadgeProps } from './types.js'

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { tone = 'neutral', variant = 'soft', className, children, ...props },
  ref,
) {
  return (
    <span
      {...props}
      ref={ref}
      className={className ? `ac-Badge ${className}` : 'ac-Badge'}
      data-ac="Badge"
      data-tone={tone}
      data-variant={variant}
    >
      {children}
    </span>
  )
})
