import * as React from 'react'
import type { ResizeHandleProps } from './types.js'
import { clampWidth } from './widths.js'

const activeDrag = new WeakMap<Document, () => void>()
const useClientLayoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect

export const ResizeHandle = React.forwardRef<HTMLDivElement, ResizeHandleProps>(function ResizeHandle(
  { side, value, min, max, label, controls, onResize, onCommit, onReset }, ref,
) {
  const cancel = React.useRef<() => void>(undefined)
  const callbacks = React.useRef({ onResize, onCommit })
  useClientLayoutEffect(() => { callbacks.current = { onResize, onCommit } }, [onResize, onCommit])
  useClientLayoutEffect(() => () => cancel.current?.(), [])

  function start(event: React.PointerEvent<HTMLDivElement>) {
    if (event.isPrimary === false || (event.pointerType === 'mouse' && event.button !== 0)) return
    const handle = event.currentTarget
    const doc = handle.ownerDocument
    const win = doc.defaultView!
    activeDrag.get(doc)?.()
    event.preventDefault()
    handle.focus()

    const { pointerId, clientX } = event
    try {
      handle.setPointerCapture?.(pointerId)
    } catch {
      // The pointer may have become inactive. Window listeners still finish the gesture.
    }
    const direction = side === 'left' ? 1 : -1
    let latest = value
    const style = doc.body.style
    const { cursor, userSelect, webkitUserSelect } = style
    style.cursor = 'col-resize'
    style.userSelect = style.webkitUserSelect = 'none'

    function move(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      latest = clampWidth(value + direction * (e.clientX - clientX), min, max)
      callbacks.current.onResize(latest)
    }
    function release() {
      win.removeEventListener('pointermove', move)
      win.removeEventListener('pointerup', endPointer)
      win.removeEventListener('pointercancel', endPointer)
      win.removeEventListener('blur', commit)
      handle.removeEventListener('lostpointercapture', endPointer)
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId)
      style.cursor = cursor
      style.userSelect = userSelect
      style.webkitUserSelect = webkitUserSelect
      activeDrag.delete(doc)
      cancel.current = undefined
    }
    function commit() {
      release()
      callbacks.current.onCommit(latest)
    }
    function endPointer(e: PointerEvent) {
      if (e.pointerId === pointerId) commit()
    }

    win.addEventListener('pointermove', move)
    win.addEventListener('pointerup', endPointer)
    win.addEventListener('pointercancel', endPointer)
    win.addEventListener('blur', commit)
    handle.addEventListener('lostpointercapture', endPointer)
    activeDrag.set(doc, commit)
    cancel.current = release
  }

  function keyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const step = (event.shiftKey ? 48 : 16) * (side === 'left' ? 1 : -1)
    let next: number
    switch (event.key) {
      case 'ArrowLeft': next = value - step; break
      case 'ArrowRight': next = value + step; break
      case 'Home': next = min; break
      case 'End': next = max; break
      case 'Enter':
      case '0':
        event.preventDefault()
        onReset()
        return
      default: return
    }
    event.preventDefault()
    next = clampWidth(next, min, max)
    onResize(next)
    onCommit(next)
  }

  return <div ref={ref} className="ac-ResizeHandle" data-ac="ResizeHandle" data-side={side}
    role="separator" tabIndex={0} aria-orientation="vertical" aria-label={label} aria-controls={controls}
    aria-valuenow={Math.round(value)} aria-valuemin={Math.round(min)} aria-valuemax={Math.round(max)}
    onPointerDown={start} onKeyDown={keyDown} onDoubleClick={onReset} />
})
ResizeHandle.displayName = 'ResizeHandle'
