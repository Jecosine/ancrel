import * as React from 'react'
import { layoutEffect } from '../overlay/stack.js'
import type { ChipBarProps } from './types.js'

export const ChipBar = React.forwardRef<HTMLDivElement, ChipBarProps>(function ChipBar(
  { 'aria-label': label, children, className }, ref,
) {
  const track = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => track.current!, [])

  function measure() {
    const node = track.current
    if (!node) return
    const rtl = getComputedStyle(node).direction === 'rtl'
    const offset = rtl ? -node.scrollLeft : node.scrollLeft
    const start = offset > 0.5
    const end = node.scrollWidth - node.clientWidth - offset > 0.5
    node.parentElement!.toggleAttribute('data-left', rtl ? end : start)
    node.parentElement!.toggleAttribute('data-right', rtl ? start : end)
  }

  layoutEffect(() => {
    const node = track.current!
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    observer?.observe(node.firstElementChild!)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [children])

  return <div className={['ac-ChipBar', className].filter(Boolean).join(' ')} data-ac="ChipBar">
    <div className="ac-ChipBar-track" ref={track} role="group" aria-label={label}
      onScroll={measure} onFocus={event => {
        if (event.currentTarget.contains(event.target)) {
          event.target.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
        }
      }}>
      <div className="ac-ChipBar-items">{children}</div>
    </div>
  </div>
})
