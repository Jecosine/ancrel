import * as React from 'react'
import { Badge, Button, TextInput } from '@ancrel/ui'
import type { FilterBarProps } from './types.js'

export type * from './types.js'

export const FilterBar = React.forwardRef<HTMLDivElement, FilterBarProps>(function FilterBar(
  { value, onValueChange, label, placeholder, filters, actions, className }, ref,
) {
  return <div ref={ref} role="search" aria-label={label} data-ac="FilterBar"
    className={['ac-FilterBar', className].filter(Boolean).join(' ')}>
    <TextInput type="text" role="searchbox" aria-label={label} placeholder={placeholder} value={value}
      onChange={event => onValueChange(event.currentTarget.value)} />
    {filters}
    {actions ?? (value !== '' && <>
      <Badge>1 active filter</Badge>
      <Button size="sm" onClick={() => onValueChange('')}>Clear</Button>
    </>)}
  </div>
})
