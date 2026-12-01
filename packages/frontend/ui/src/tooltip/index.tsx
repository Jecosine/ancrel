import * as React from 'react'
import { Anchor, type TriggerProps } from '../overlay/anchor.js'
import { LayerStack, useDismiss } from '../overlay/index.js'
import { layoutEffect } from '../overlay/stack.js'
import type { TooltipProps } from './types.js'

const Hint = React.forwardRef<HTMLDivElement, TooltipProps>(function Hint(
  { children, content, delayMs = 350, placement = 'top' }, forwardedRef,
) {
  const anchor = React.useRef<HTMLSpanElement>(null)
  const hint = React.useRef<HTMLDivElement | null>(null)
  const ref = React.useCallback((node: HTMLDivElement | null) => {
    hint.current = node
    if (typeof forwardedRef === 'function') return forwardedRef(node)
    if (forwardedRef) forwardedRef.current = node
  }, [forwardedRef])
  const [open, setOpen] = React.useState(false)
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hovering = React.useRef(false)
  const focused = React.useRef(false)
  const id = React.useId()
  const clear = () => clearTimeout(timer.current)
  const close = () => { clear(); setOpen(false) }
  layoutEffect(() => clear, [])
  useDismiss({ open, layerRef: hint, triggerRef: anchor, onDismiss: close })

  const element = children as React.ReactElement<TriggerProps>
  const description = [element.props['aria-describedby'], open && id].filter(Boolean).join(' ') || undefined
  const leave = (target: EventTarget | null) => {
    if (target instanceof Node && (hint.current?.contains(target) || anchor.current?.contains(target))) return
    hovering.current = false
    if (!focused.current) close()
  }
  const trigger = React.cloneElement(element, {
    'aria-describedby': description,
    onMouseEnter(event) {
      element.props.onMouseEnter?.(event)
      if (event.defaultPrevented) return
      hovering.current = true
      clear()
      if (delayMs <= 0) setOpen(true)
      else timer.current = setTimeout(() => setOpen(true), delayMs)
    },
    onMouseLeave(event) {
      element.props.onMouseLeave?.(event)
      leave(event.relatedTarget)
    },
    onFocus(event) {
      element.props.onFocus?.(event)
      if (event.defaultPrevented) return
      focused.current = true
      clear()
      setOpen(true)
    },
    onBlur(event) {
      element.props.onBlur?.(event)
      focused.current = false
      if (!hovering.current) close()
    },
  })
  return <Anchor open={open} anchorRef={anchor} trigger={trigger} panel={style =>
    <div ref={ref} role="tooltip" data-ac="Tooltip" id={id} className="ac-Floating ac-Tooltip" style={style}
      data-placement={placement} onMouseEnter={() => { hovering.current = true }} onMouseLeave={event => leave(event.relatedTarget)}>
      {content}
    </div>
  } />
})

export const Tooltip = React.forwardRef<HTMLDivElement, TooltipProps>(function Tooltip(props, ref) {
  return <LayerStack><Hint {...props} ref={ref} /></LayerStack>
})
