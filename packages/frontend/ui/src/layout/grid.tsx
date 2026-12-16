import * as React from 'react'
import type { GridProps } from './types.js'

export const Grid = React.forwardRef<HTMLElement, GridProps>(
  ({ as: Tag = 'div', columns = 'auto', minColumn = 'field', gap = 'gap', align, padding = 'none',
    className, children, ...props }, ref) => (
    <Tag {...props} ref={ref as never} data-ac="Grid" data-columns={columns}
      data-min-column={columns === 'auto' ? minColumn : undefined} data-gap={gap} data-align={align}
      data-padding={padding} className={['ac-Grid', className].filter(Boolean).join(' ')}>
      {children}
    </Tag>
  ),
)
Grid.displayName = 'Grid'
