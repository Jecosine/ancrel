import * as React from 'react'
import type { InlineProps } from './types.js'

export const Inline = React.forwardRef<HTMLElement, InlineProps>(
  ({ as: Tag = 'div', gap = 'snug', align = 'center', justify = 'start', wrap = true, padding = 'none',
    className, children, ...props }, ref) => (
    <Tag {...props} ref={ref as never} data-ac="Inline" data-gap={gap} data-align={align} data-justify={justify}
      data-wrap={wrap} data-padding={padding} className={['ac-Inline', className].filter(Boolean).join(' ')}>
      {children}
    </Tag>
  ),
)
Inline.displayName = 'Inline'
