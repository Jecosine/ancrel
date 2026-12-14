import * as React from 'react'
import { createPortal } from 'react-dom'
import { NarrowShell, useNarrow } from '../narrow.js'
import { Badge, BottomSheet, Button, ChipBar, TextInput } from '@ancrel/ui'
import type { FilterBarProps } from './types.js'

export type * from './types.js'

const subscribe = () => () => {}
const client = () => true
const server = () => false

function Filters({ label, compact, children }: { label: string; compact: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false)
  // The portal always targets the same element, even when its mount point
  // moves from the inline row to the sheet and back.
  const mounted = React.useSyncExternalStore(subscribe, client, server)
  const [host] = React.useState(() => {
    if (typeof document === 'undefined') return
    const element = document.createElement('div')
    element.className = 'ac-FilterBar-host'
    return element
  })
  const attach = React.useCallback((node: HTMLDivElement | null) => {
    if (!host) return
    if (node) node.append(host)
    else host.remove()
  }, [host])
  React.useEffect(() => { if (!compact) setOpen(false) }, [compact])
  if (!mounted || !host) return <>{children}</>
  return <>
    {compact ? <>
      <Button size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={event => {
        event.currentTarget.focus()
        setOpen(true)
      }}>{label}</Button>
      <BottomSheet open={open} title={label} onOpenChange={setOpen} defaultDetent="half">
        <div ref={attach} />
      </BottomSheet>
    </> : <div className="ac-FilterBar-host" ref={attach} />}
    {createPortal(children, host)}
  </>
}

export const FilterBar = React.forwardRef<HTMLDivElement, FilterBarProps>(function FilterBar(
  { value, onValueChange, label, placeholder, filters, actions, className,
    narrowBreakpoint, narrowMode = 'wrap', activeChips, filterButtonLabel = 'Filters' }, ref,
) {
  const [root, narrow] = useNarrow(ref, narrowMode === 'sheet', narrowBreakpoint)
  const inShell = React.useContext(NarrowShell)
  const compact = narrowMode === 'sheet' && (narrow || (narrowBreakpoint === undefined && inShell))
  const hasFilters = filters != null && typeof filters !== 'boolean' && filters !== '' &&
    (!Array.isArray(filters) || filters.length > 0)
  return <div ref={root} data-ac-touch={compact ? 'auto' : undefined} role="search" aria-label={label} data-ac="FilterBar"
    className={['ac-FilterBar', className].filter(Boolean).join(' ')}>
    <TextInput type="text" role="searchbox" aria-label={label} placeholder={placeholder} value={value}
      onChange={event => onValueChange(event.currentTarget.value)} />
    {compact && value !== '' && <Button size="sm" onClick={() => onValueChange('')}>Clear</Button>}
    {compact && activeChips != null && <ChipBar aria-label="Active filters">{activeChips}</ChipBar>}
    {hasFilters && <Filters compact={compact} label={filterButtonLabel}>{filters}</Filters>}
    {actions ?? (!compact && value !== '' && <>
      <Badge>1 active filter</Badge>
      <Button size="sm" onClick={() => onValueChange('')}>Clear</Button>
    </>)}
  </div>
})
