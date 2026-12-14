import * as React from 'react'

// WebKit can reveal a focused editor again after the breakpoint commit.
export function useReadingPosition(root: React.RefObject<HTMLDivElement | null>,
  active: React.RefObject<HTMLElement | null>, breakpoint: number) {
  const narrow = React.useRef(false)
  const scroller = React.useRef<Element | null>(null)
  const frame = React.useRef<number | undefined>(undefined)
  React.useEffect(() => {
    const shell = root.current!
    const view = shell.ownerDocument.defaultView!
    function remember(event: Event) {
      if (event.target instanceof view.Element && active.current?.contains(event.target)) scroller.current = event.target
    }
    shell.addEventListener('scroll', remember, true)
    return () => {
      shell.removeEventListener('scroll', remember, true)
      if (frame.current !== undefined) view.cancelAnimationFrame(frame.current)
    }
  }, [root, active])
  return (width: number) => {
    const main = active.current
    if (!main || (width < breakpoint) === narrow.current) return
    narrow.current = width < breakpoint
    const view = main.ownerDocument.defaultView!
    const focus = main.ownerDocument.activeElement
    const offsets = new Map<Element, number>([[main, main.scrollTop]])
    if (scroller.current && main.contains(scroller.current)) offsets.set(scroller.current, scroller.current.scrollTop)
    for (let parent = main.parentElement; parent; parent = parent.parentElement) {
      if (parent.scrollTop) offsets.set(parent, parent.scrollTop)
    }
    if (frame.current !== undefined) view.cancelAnimationFrame(frame.current)
    frame.current = view.requestAnimationFrame(() => {
      frame.current = view.requestAnimationFrame(() => {
        if (!main.isConnected || main.ownerDocument.activeElement !== focus) return
        for (const [node, top] of offsets) if (node.isConnected && node.scrollTop !== top) node.scrollTop = top
      })
    })
  }
}
