import * as React from 'react'
import type { IconButtonProps } from './types.js'

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, pressed, variant = 'ghost', tone = 'neutral', shape = 'rounded', size = 'md', type = 'button', className, ...props },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      aria-pressed={pressed ?? props['aria-pressed']}
      className={className ? `ac-IconButton ${className}` : 'ac-IconButton'}
      data-ac="IconButton"
      data-variant={variant}
      data-tone={tone}
      data-shape={shape}
      data-size={size}
    >
      <span data-slot="icon" aria-hidden="true">{icon}</span>
    </button>
  )
})
