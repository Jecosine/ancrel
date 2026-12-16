import { useControllableState } from '../internal/index.js'
import * as React from 'react'
import type { TabsProps, TabListProps, TabProps, TabPanelProps } from './types.js'

type Part = { kind: 'tab' | 'panel'; value: string; id: string; disabled?: boolean }

interface TabsState {
  prefix: string
  parts: Part[]
  register(part: Part): () => void
  selected?: string
  tabStop?: string
  orientation: 'horizontal' | 'vertical'
  focus(value?: string): void
  select(value: string): void
}

const Context = React.createContext<TabsState | null>(null)
const useMountEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect

function useTabs() {
  const tabs = React.useContext(Context)
  if (!tabs) throw new Error('TabList, Tab and TabPanel must be rendered inside Tabs.')
  return tabs
}

function partId(prefix: string, kind: Part['kind'], value: string) {
  return `${prefix}-${kind}-${encodeURIComponent(value)}`
}

function usePart(kind: Part['kind'], value: string, customId?: string, disabled?: boolean) {
  const tabs = useTabs()
  const id = customId ?? partId(tabs.prefix, kind, value)
  const { register } = tabs
  useMountEffect(() => register({ kind, value, id, disabled }), [register, kind, value, id, disabled])
  const other = kind === 'tab' ? 'panel' : 'tab'
  const pairedId = tabs.parts.find(p => p.kind === other && p.value === value)?.id
    ?? partId(tabs.prefix, other, value)
  return { tabs, id, pairedId }
}

export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(function Tabs(
  { value, defaultValue, onValueChange, orientation = 'horizontal', variant = 'line', className, children, ...props }, ref,
) {
  const prefix = React.useId()
  const [choice, change, setChoice] = useControllableState<string | undefined>(
    'Tabs', value, defaultValue, next => { if (next !== undefined) onValueChange?.(next) },
  )
  const [focused, setFocused] = React.useState<string>()
  const [parts, setParts] = React.useState<Part[]>([])
  const register = React.useCallback((part: Part) => {
    setParts(previous => [...previous, part])
    return () => setParts(previous => previous.filter(p => p !== part))
  }, [])
  const tabParts = parts.filter(p => p.kind === 'tab')
  const enabled = tabParts.filter(p => !p.disabled)
  const choiceIsEnabled = enabled.some(p => p.value === choice)
  const selected = choiceIsEnabled || !tabParts.length ? choice : enabled[0]?.value
  const tabStop = [focused, selected].find(key => enabled.some(p => p.value === key))
    ?? enabled[0]?.value ?? selected
  useMountEffect(() => {
    if (value === undefined && selected !== choice) setChoice(selected)
  }, [value, selected, choice])

  function select(next: string) {
    if (next === selected) return
    change(next)
  }

  return <Context.Provider value={{ prefix, parts, register, selected, tabStop, orientation, focus: setFocused, select }}>
    <div {...props} ref={ref} data-ac="Tabs" data-orientation={orientation} data-variant={variant}
      className={className ? `ac-Tabs ${className}` : 'ac-Tabs'}>{children}</div>
  </Context.Provider>
})

export const TabList = React.forwardRef<HTMLDivElement, TabListProps>(function TabList(
  { className, onBlur, ...props }, ref,
) {
  const tabs = useTabs()
  return <div {...props} ref={ref} role="tablist" aria-orientation={tabs.orientation} data-ac="TabList"
    className={className ? `ac-TabList ${className}` : 'ac-TabList'}
    onBlur={event => {
      onBlur?.(event)
      if (!event.currentTarget.contains(event.relatedTarget)) tabs.focus(undefined)
    }} />
})

export const Tab = React.forwardRef<HTMLButtonElement, TabProps>(function Tab(
  { value, id: customId, disabled, className, onKeyDown, onClick, onFocus, type = 'button', ...props }, ref,
) {
  const { tabs, id, pairedId } = usePart('tab', value, customId, disabled)
  function handleKey(event: React.KeyboardEvent<HTMLButtonElement>) {
    onKeyDown?.(event)
    if (event.defaultPrevented || disabled) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!event.repeat) event.currentTarget.click()
      return
    }
    const list = event.currentTarget.closest('[role="tablist"]')
    if (!list) return
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]:enabled'))
      .filter(tab => tab.closest('[role="tablist"]') === list)
    const index = buttons.indexOf(event.currentTarget)
    const vertical = tabs.orientation === 'vertical'
    let next: number
    switch (event.key) {
      case 'Home': next = 0; break
      case 'End': next = buttons.length - 1; break
      case vertical ? 'ArrowUp' : 'ArrowLeft': next = (index - 1 + buttons.length) % buttons.length; break
      case vertical ? 'ArrowDown' : 'ArrowRight': next = (index + 1) % buttons.length; break
      default: return
    }
    event.preventDefault()
    buttons[next]?.focus()
  }

  return <button {...props} ref={ref} type={type} role="tab" id={id} disabled={disabled} value={value}
    data-ac="Tab" className={className ? `ac-Tab ${className}` : 'ac-Tab'}
    aria-selected={value === tabs.selected} aria-controls={pairedId}
    tabIndex={!disabled && value === tabs.tabStop ? 0 : -1}
    onKeyDown={handleKey} onFocus={event => { onFocus?.(event); tabs.focus(value) }}
    onClick={event => {
      onClick?.(event)
      if (!event.defaultPrevented && !disabled) tabs.select(value)
    }} />
})

export const TabPanel = React.forwardRef<HTMLDivElement, TabPanelProps>(function TabPanel(
  { value, id: customId, className, tabIndex = 0, ...props }, ref,
) {
  const { tabs, id, pairedId } = usePart('panel', value, customId)
  return <div {...props} ref={ref} id={id} role="tabpanel" aria-labelledby={pairedId}
    hidden={value !== tabs.selected} tabIndex={tabIndex} data-ac="TabPanel"
    className={className ? `ac-TabPanel ${className}` : 'ac-TabPanel'} />
})
