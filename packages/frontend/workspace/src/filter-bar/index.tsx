import * as React from 'react'
import { createPortal } from 'react-dom'
import { NarrowShell, useNarrow } from '../narrow.js'
import { Badge, BottomSheet, Button, ChipBar, TextInput } from '@ancrel/ui'
import type { ResponsiveFilterBarProps, FilterBarProps } from './types.js'

export type * from './types.js'

function FilterSheet({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false)
  // Keep one portal target between openings so uncontrolled controls and
  // composite filters retain both DOM state and their React component state.
  const [host] = React.useState(() => document.createElement('div'))
  const attach = React.useCallback((node: HTMLDivElement | null) => {
    if (node) node.append(host)
    else host.remove()
  }, [host])
  return <>
    <Button size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={event => {
      event.currentTarget.focus()
      setOpen(true)
    }}>{label}</Button>
    <BottomSheet open={open} title={label} onOpenChange={setOpen} defaultDetent="half">
      <div ref={attach} />
    </BottomSheet>
    {createPortal(children, host)}
  </>
}

export const FilterBar:
  React.ForwardRefExoticComponent<ResponsiveFilterBarProps & React.RefAttributes<HTMLDivElement>> &
  React.ForwardRefExoticComponent<FilterBarProps & React.RefAttributes<HTMLDivElement>> =
  React.forwardRef<HTMLDivElement, ResponsiveFilterBarProps>(function FilterBar(
  { value, onValueChange, label, placeholder, filters, actions, className,
    narrowMode = 'wrap', activeChips, filterButtonLabel = 'Filters' }, ref,
) {
  const [root, narrow] = useNarrow(ref, narrowMode === 'sheet')
  const inShell = React.useContext(NarrowShell)
  const compact = narrowMode === 'sheet' && (narrow || inShell)
  const hasFilters = filters != null && typeof filters !== 'boolean' && filters !== '' &&
    (!Array.isArray(filters) || filters.length > 0)
  return <div ref={root} data-ac-touch={compact ? 'auto' : undefined} role="search" aria-label={label} data-ac="FilterBar"
    className={['ac-FilterBar', className].filter(Boolean).join(' ')}>
    <TextInput type="text" role="searchbox" aria-label={label} placeholder={placeholder} value={value}
      onChange={event => onValueChange(event.currentTarget.value)} />
    {compact ? <>
      {value !== '' && <Button size="sm" onClick={() => onValueChange('')}>Clear</Button>}
      {activeChips != null && <ChipBar aria-label="Active filters">{activeChips}</ChipBar>}
      {hasFilters && <FilterSheet label={filterButtonLabel}>{filters}</FilterSheet>}
      {actions}
    </> : <>
      {filters}
      {actions ?? (value !== '' && <>
        <Badge>1 active filter</Badge>
        <Button size="sm" onClick={() => onValueChange('')}>Clear</Button>
      </>)}
    </>}
  </div>
})
