import * as React from 'react'

// WebKit can reveal a focused editor again after the breakpoint commit.
export function useReadingPosition(root: React.RefObject<HTMLDivElement | null>,
  active: React.RefObject<HTMLElement | null>, breakpoint: number) {
  const measuring = React.useRef(false)
  const stable = React.useRef(new WeakMap<Element, number>())
  const scroller = React.useRef<Element | null>(null)
  const frame = React.useRef<number | undefined>(undefined)
  React.useEffect(() => {
    const shell = root.current!
    const view = shell.ownerDocument.defaultView!
    function remember(event: Event) {
      if (measuring.current || frame.current !== undefined) return
      const node = event.target
      if (node instanceof view.Element && active.current?.contains(node)) {
        stable.current.set(node, node.scrollTop)
        scroller.current = node
      }
    }
    shell.addEventListener('scroll', remember, true)
    return () => {
      shell.removeEventListener('scroll', remember, true)
      if (frame.current !== undefined) view.cancelAnimationFrame(frame.current)
      frame.current = undefined
      measuring.current = false
    }
  }, [root, active])
  function start(viewport: boolean) {
    // A script may have just set scrollTop. Its scroll event can be delivered
    // *after* the window resize, while the previous layout is still in place.
    const main = active.current
    if (viewport && main && frame.current === undefined) stable.current.set(main, main.scrollTop)
    measuring.current = true
  }
  function measure(width: number, previous?: number) {
    measuring.current = false
    if (width <= 0 || width === previous) return
    const main = active.current
    if (!main) return
    const view = main.ownerDocument.defaultView!
    const focus = main.ownerDocument.activeElement
    const crossed = (width < breakpoint) !== (previous !== undefined && previous < breakpoint)
    if (!crossed && (previous === undefined || !main.contains(focus))) return
    const offsets = new Map<Element, number>([[main, stable.current.get(main) ?? main.scrollTop]])
    const nested = scroller.current
    if (nested && nested !== main && main.contains(nested)) offsets.set(nested, stable.current.get(nested) ?? nested.scrollTop)
    for (let parent = main.parentElement; parent; parent = parent.parentElement) {
      if (parent.scrollTop) offsets.set(parent, parent.scrollTop)
    }
    if (frame.current !== undefined) view.cancelAnimationFrame(frame.current)
    const restore = () => {
      if (!main.isConnected || main.ownerDocument.activeElement !== focus) return
      for (const [node, top] of offsets) if (node.isConnected && node.scrollTop !== top) node.scrollTop = top
    }
    // Undo pre-commit reveal now, then guard against another one after layout.
    restore()
    frame.current = view.requestAnimationFrame(() => {
      restore()
      frame.current = view.requestAnimationFrame(() => {
        frame.current = undefined
        restore()
        for (const node of offsets.keys()) stable.current.set(node, node.scrollTop)
      })
    })
  }
  return { start, measure }
}
