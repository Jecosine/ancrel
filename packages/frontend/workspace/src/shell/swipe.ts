import * as React from 'react'
import type { ShellPane } from './types.js'

// Observe touch gestures without adding a hit area over links or reserving
// the system back edge. Ignore vertical pans and nested horizontal scrollers.
export function useNavigationSwipe(enabled: boolean, pane: ShellPane, show: (pane: ShellPane) => void) {
  const start = React.useRef<React.Touch | null>(null)
  if (!enabled || pane === 'inspector') return
  return {
    onTouchStartCapture(event: React.TouchEvent<HTMLDivElement>) {
      start.current = null
      if (event.touches.length !== 1) return
      const point = event.touches[0]
      const target = event.target as HTMLElement
      if (pane === 'main') {
        const x = point.clientX - event.currentTarget.getBoundingClientRect().left
        if (x < 24 || x > 48 || !event.currentTarget.contains(target)) return
      } else if (!target.closest('.ac-WorkspaceShell-navigation')) return
      for (let el: HTMLElement | null = target; el && el !== event.currentTarget; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth && /auto|scroll/.test(getComputedStyle(el).overflowX)) return
      }
      start.current = point
    },
    onTouchCancelCapture() { start.current = null },
    onTouchEndCapture(event: React.TouchEvent<HTMLDivElement>) {
      const from = start.current
      start.current = null
      const to = event.changedTouches[0]
      if (!from || !to || from.identifier !== to.identifier) return
      const dx = to.clientX - from.clientX
      if (Math.abs(dx) < Math.max(56, 2 * Math.abs(to.clientY - from.clientY))) return
      if (pane === 'main' && dx > 0) show('sidebar')
      if (pane === 'sidebar' && dx < 0) show('main')
    },
  }
}
