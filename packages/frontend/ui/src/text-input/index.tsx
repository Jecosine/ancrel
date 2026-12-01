import * as React from 'react'
import { useFieldControl } from '../field/context.js'
import type { TextInputProps } from './types.js'

export const TextInput = React.forwardRef<HTMLInputElement, TextInputProps>(
  ({ size = 'md', leading, trailing, invalid, className, ...props }, ref) => {
    const control = useFieldControl({ ...props, invalid })
    return (
      <span className={['ac-TextInputFrame', className].filter(Boolean).join(' ')}
        data-size={size} data-invalid={control['aria-invalid']} data-disabled={props.disabled}>
        {leading != null && <span className="ac-TextInputAdornment">{leading}</span>}
        <input {...props} {...control} ref={ref} data-ac="TextInput" data-size={size} className="ac-TextInput" />
        {trailing != null && <span className="ac-TextInputAdornment">{trailing}</span>}
      </span>
    )
  },
)
TextInput.displayName = 'TextInput'
