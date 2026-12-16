import * as React from 'react'
import type { DividerProps } from './types.js'

export const Divider = React.forwardRef<HTMLHRElement, DividerProps>(
  ({ orientation = 'horizontal', decorative = true, className, ...props }, ref) => (
    <hr {...props} ref={ref} data-ac="Divider" data-orientation={orientation}
      aria-orientation={!decorative && orientation === 'vertical' ? 'vertical' : undefined}
      role={decorative ? 'presentation' : undefined} aria-hidden={decorative ? 'true' : undefined}
      className={['ac-Divider', className].filter(Boolean).join(' ')} />
  ),
)
Divider.displayName = 'Divider'
