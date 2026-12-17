import * as React from 'react'
import { useFieldControl } from '../field/context.js'
import type { CheckboxProps } from './types.js'

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ checked, defaultChecked, label, onCheckedChange, className, shape = 'square', ...props }, ref) => {
    const control = useFieldControl(props)
    const mixed = checked === 'mixed'
    const attachInput = React.useCallback((node: HTMLInputElement | null) => {
      if (node) node.indeterminate = mixed
      if (typeof ref === 'function') return ref(node)
      if (ref) ref.current = node
    }, [mixed, ref])

    const input = (
      <input {...props} {...control} type="checkbox" ref={attachInput} data-ac="Checkbox" data-shape={shape}
        className={['ac-Checkbox', className].filter(Boolean).join(' ')}
        checked={checked === undefined ? undefined : checked === true}
        defaultChecked={checked === undefined ? defaultChecked : undefined}
        aria-checked={checked ?? props['aria-checked']}
        onChange={event => {
          // Native activation clears indeterminate even if the owner keeps the mixed value.
          const node = event.currentTarget
          if (mixed) node.indeterminate = true
          onCheckedChange?.(mixed || node.checked, event)
        }} />
    )
    return label == null ? input : <label className="ac-CheckboxLabel">{input}{label}</label>
  },
)
Checkbox.displayName = 'Checkbox'
