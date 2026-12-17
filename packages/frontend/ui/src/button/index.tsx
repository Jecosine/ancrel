import * as React from 'react'
import type { ButtonProps } from './types.js'

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary', tone = 'neutral', fullWidth = false, size = 'md', type = 'button', disabled, loading = false,
    loadingLabel = 'Loading', leadingIcon, trailingIcon, children, className, ...props
  },
  ref,
) {
  return (
    <button
      {...props}
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || props['aria-busy']}
      aria-label={loading ? loadingLabel : props['aria-label']}
      aria-labelledby={loading ? undefined : props['aria-labelledby']}
      className={className ? `ac-Button ${className}` : 'ac-Button'}
      data-ac="Button"
      data-variant={variant}
      data-tone={tone}
      data-full-width={fullWidth || undefined}
      data-size={size}
    >
      <span data-slot="content" aria-hidden={loading || undefined}>
        {leadingIcon != null && <span data-slot="icon" aria-hidden="true">{leadingIcon}</span>}
        {children}
        {trailingIcon != null && <span data-slot="icon" aria-hidden="true">{trailingIcon}</span>}
      </span>
      <span data-slot="loading" aria-hidden={!loading || undefined}>{loadingLabel}</span>
    </button>
  )
})
