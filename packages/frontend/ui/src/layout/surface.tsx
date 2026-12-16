import * as React from 'react'
import type { SurfaceProps } from './types.js'

export const Surface = React.forwardRef<HTMLElement, SurfaceProps>(
  ({ as: Tag = 'div', tone = 'panel', padding = 'inset', radius = 'panel', border = 'hairline',
    className, children, ...props }, ref) => (
    <Tag data-ac="Surface" {...props} ref={ref as never} data-tone={tone} data-padding={padding}
      data-radius={radius} data-border={border} className={['ac-Surface', className].filter(Boolean).join(' ')}>
      {children}
    </Tag>
  ),
)
Surface.displayName = 'Surface'
