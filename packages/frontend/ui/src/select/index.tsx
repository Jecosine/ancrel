import * as React from 'react'
import { ChevronDown } from '@ancrel/icons'
import { useFieldControl } from '../field/context.js'
import type { SelectProps } from './types.js'

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ size = 'md', options, placeholder, invalid, className, children, defaultValue, ...props }, ref) => {
    const control = useFieldControl({ ...props, invalid })
    const showPlaceholder = placeholder !== undefined
    const startEmpty = showPlaceholder && !props.multiple && props.value === undefined
    return (
      <span className={['ac-SelectFrame', className].filter(Boolean).join(' ')}
        data-size={size} data-invalid={control['aria-invalid']} data-disabled={props.disabled}>
        <select {...props} {...control} ref={ref} data-ac="Select" data-size={size}
          className="ac-Select"
          defaultValue={defaultValue ?? (startEmpty ? '' : undefined)}>
          {showPlaceholder && <option disabled hidden value="">{placeholder}</option>}
          {options ? options.map(({ value, label, disabled }) =>
            <option key={value} value={value} disabled={disabled}>{label}</option>,
          ) : children}
        </select>
        <span className="ac-SelectAdornment" aria-hidden="true">
          <ChevronDown className="ac-SelectAdornment-icon" />
        </span>
      </span>
    )
  },
)
Select.displayName = 'Select'
