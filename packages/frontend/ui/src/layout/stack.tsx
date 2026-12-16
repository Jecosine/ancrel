import * as React from 'react'
import type { StackProps } from './types.js'

export const Stack = React.forwardRef<HTMLElement, StackProps>(
  ({ as: Tag = 'div', gap = 'gap', align, padding = 'none', className, children, ...props }, ref) => (
    <Tag {...props} ref={ref as never} data-ac="Stack" data-gap={gap} data-align={align} data-padding={padding}
      className={['ac-Stack', className].filter(Boolean).join(' ')}>
      {children}
    </Tag>
  ),
)
Stack.displayName = 'Stack'
