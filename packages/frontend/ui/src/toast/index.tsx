import * as React from 'react'
import { X } from '@ancrel/icons'
import { Button } from '../button/index.js'
import { Portal } from '../overlay/index.js'
import { layoutEffect } from '../overlay/stack.js'
import type { ToastViewportProps, ToastController, ToastProviderProps, ToastItem as ToastRecord } from './types.js'

const Context = React.createContext<ToastController | null>(null)

export function ToastProvider({ children }: ToastProviderProps): React.ReactElement
export function ToastProvider({ children, durationMs = 4500 }: ToastProviderProps): React.ReactElement {
  const [items, setItems] = React.useState<readonly ToastRecord[]>([])
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const mounted = React.useRef(true)
  const prefix = React.useId()
  const sequence = React.useRef(0)

  layoutEffect(() => {
    mounted.current = true
    const active = timers.current
    return () => {
      mounted.current = false
      for (const timer of active.values()) clearTimeout(timer)
      active.clear()
    }
  }, [])

  const dismiss = React.useCallback((id: string) => {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    if (mounted.current) setItems(current => current.filter(item => item.id !== id))
  }, [])
  const push = React.useCallback<ToastController['push']>(options => {
    const id = prefix + '-' + ++sequence.current
    if (!mounted.current) return id
    setItems(current => [...current, { ...options, id }])
    const duration = options.durationMs ?? durationMs
    if (duration > 0 && Number.isFinite(duration)) {
      timers.current.set(id, setTimeout(() => dismiss(id), duration))
    }
    return id
  }, [prefix, durationMs, dismiss])
  const value = React.useMemo(() => ({ items, push, dismiss }), [items, push, dismiss])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useToast(): ToastController {
  const value = React.useContext(Context)
  if (!value) throw new Error('useToast requires a ToastProvider')
  return value
}

export type ToastItem = ToastRecord

export function ToastItem(props: ToastItem): React.ReactElement | null {
  const { dismiss } = useToast()
  return <div className="ac-ToastItem" data-ac="ToastItem" data-tone={props.tone ?? 'neutral'}>
    <div>{props.message}</div>
    <Button variant="ghost" size="sm" aria-label="Dismiss" onClick={() => dismiss(props.id)}>
      <X size={14} />
    </Button>
  </div>
}

export const ToastViewport = React.forwardRef<HTMLDivElement, ToastViewportProps>(function ToastViewport(
  { 'aria-label': label = 'Notifications', className }, ref,
) {
  const { items } = useToast()
  return <Portal><div ref={ref} role="region" aria-label={label} data-ac="ToastViewport"
    className={['ac-ToastViewport', className].filter(Boolean).join(' ')}>
    <div className="ac-ToastLane" role="status" aria-live="polite" aria-atomic="false" aria-relevant="additions">
      {items.filter(item => item.tone !== 'danger').map(item => <ToastItem key={item.id} {...item} />)}
    </div>
    <div className="ac-ToastLane" role="alert" aria-live="assertive" aria-atomic="false" aria-relevant="additions">
      {items.filter(item => item.tone === 'danger').map(item => <ToastItem key={item.id} {...item} />)}
    </div>
  </div></Portal>
})
