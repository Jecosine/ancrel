import * as React from 'react'
import { Modal } from '../overlay/modal.js'
import type { BottomSheetProps, SheetDetent } from './types.js'

const order: SheetDetent[] = ['peek', 'half', 'full']

interface Drag {
  id: number
  start: number
  height: number
  sizes: Record<SheetDetent, number>
  moved: boolean
}

export const BottomSheet = React.forwardRef<HTMLDivElement, BottomSheetProps>(function BottomSheet(
  { detents, detent, defaultDetent = 'half', onDetentChange, resizeLabel = 'Resize sheet', ...props }, ref,
) {
  const stops = detents?.length ? order.filter(stop => detents.includes(stop)) : order
  const [local, setLocal] = React.useState(defaultDetent)
  const requested = detent ?? local
  const current = stops.includes(requested) ? requested : stops[0]
  const index = stops.indexOf(current)
  const status = React.useId()
  const drag = React.useRef<Drag | null>(null)
  const suppressClick = React.useRef(false)
  const [panel, setPanel] = React.useState<HTMLDivElement | null>(null)
  React.useImperativeHandle(ref, () => panel!, [panel])
  React.useEffect(() => {
    if (!panel) return
    const view = panel.ownerDocument.defaultView!
    const viewport = view.visualViewport
    const update = () => {
      const height = viewport?.height ?? view.innerHeight
      const offset = Math.max(0, view.innerHeight - height - (viewport?.offsetTop ?? 0))
      panel.style.setProperty('--ac-private-sheet-height', height + 'px')
      panel.style.setProperty('--ac-private-sheet-keyboard', offset + 'px')
      panel.toggleAttribute('data-occluded', offset > 0)
    }
    update()
    viewport?.addEventListener('resize', update)
    viewport?.addEventListener('scroll', update)
    view.addEventListener('resize', update)
    return () => {
      viewport?.removeEventListener('resize', update)
      viewport?.removeEventListener('scroll', update)
      view.removeEventListener('resize', update)
      drag.current = null
      suppressClick.current = false
    }
  }, [panel])

  function change(next: SheetDetent) {
    if (next === current) return
    if (detent === undefined) setLocal(next)
    onDetentChange?.(next)
  }
  function start(event: React.PointerEvent<HTMLButtonElement>) {
    if (!panel || drag.current || event.button > 0 || event.isPrimary === false) return
    const handle = event.currentTarget
    const style = getComputedStyle(panel)
    const available = parseFloat(style.getPropertyValue('--ac-private-sheet-height')) || window.innerHeight
    const dock = parseFloat(style.getPropertyValue('--ac-private-sheet-dock')) || 0
    const peek = handle.offsetHeight + (panel.querySelector('.ac-ModalHeader')?.getBoundingClientRect().height ?? 0)
      + (panel.querySelector('.ac-ModalSafeArea')?.getBoundingClientRect().height ?? 0) || 88
    const keyboard = parseFloat(style.getPropertyValue('--ac-private-sheet-keyboard')) || 0
    const top = parseFloat(style.getPropertyValue('--ac-private-sheet-top')) || 0
    const full = available - Math.max(0, dock - keyboard) - top
    const sizes = { peek, half: Math.max(peek, full / 2), full }
    drag.current = { id: event.pointerId, start: event.clientY, sizes,
      height: panel.getBoundingClientRect().height || sizes[current], moved: false }
    suppressClick.current = false
    try {
      handle.setPointerCapture?.(event.pointerId)
    } catch {
      // The browser may already have cancelled this pointer.
      drag.current = null
    }
  }
  function move(event: React.PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current
    if (!gesture || gesture.id !== event.pointerId) return
    const delta = event.clientY - gesture.start
    if (!gesture.moved && Math.abs(delta) < 6) return
    gesture.moved = true
    panel?.style.setProperty('--ac-private-sheet-drag', Math.max(0, gesture.height - delta) + 'px')
    panel?.setAttribute('data-dragging', '')
  }
  function finish(event: React.PointerEvent<HTMLButtonElement>, cancel = false) {
    const gesture = drag.current
    if (!gesture || gesture.id !== event.pointerId) return
    drag.current = null
    panel?.style.removeProperty('--ac-private-sheet-drag')
    panel?.removeAttribute('data-dragging')
    const delta = event.clientY - gesture.start
    suppressClick.current = cancel || gesture.moved || Math.abs(delta) >= 6
    if (cancel || !suppressClick.current) return
    const height = gesture.height - delta
    const { sizes } = gesture
    if (delta > 0 && height < sizes[stops[0]] - 44) {
      if (!props.busy) props.onOpenChange(false)
      return
    }
    const distance = (stop: SheetDetent) => Math.abs(height - sizes[stop])
    change(stops.reduce((best, stop) => distance(stop) < distance(best) ? stop : best, current))
  }
  const handle = stops.length > 1 && <>
    <button type="button" className="ac-BottomSheet-handle" aria-label={resizeLabel} aria-describedby={status}
      onPointerDown={start} onPointerMove={move} onPointerUp={event => finish(event)}
      onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
      onClick={event => {
        if (!suppressClick.current || event.detail === 0) change(stops[(index + 1) % stops.length])
        suppressClick.current = false
      }}
      onKeyDown={event => {
        const next = { ArrowUp: index + 1, ArrowDown: index - 1, Home: 0, End: stops.length - 1 }
        if (!Object.hasOwn(next, event.key)) return
        event.preventDefault()
        change(stops[next[event.key as keyof typeof next]] ?? current)
      }} />
    <span className="ac-BottomSheet-status" id={status} role="status">{current}</span>
  </>
  return <Modal {...props} ref={setPanel} component="BottomSheet" side="bottom" detent={current} handle={handle} />
})
