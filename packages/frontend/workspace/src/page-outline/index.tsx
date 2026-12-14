import * as React from 'react'
import { revealCurrent } from '../reveal.js'

export interface PageOutlineItem {
  id: string
  title: React.ReactNode
  level?: 2 | 3
}

export interface ScrollSpyOptions {
  items: readonly PageOutlineItem[]
  scrollRoot?: React.RefObject<HTMLElement | null>
  offset?: number
}

export function useScrollSpy({ items, scrollRoot, offset = 0 }: ScrollSpyOptions) {
  const [active, setActive] = React.useState<string>()
  React.useEffect(() => {
    const root = scrollRoot?.current
    const doc = root?.ownerDocument ?? document
    const view = doc.defaultView!
    const port = root ?? doc.scrollingElement ?? doc.documentElement
    const target = root ?? view
    // Embedded previews may repeat document IDs outside their own root.
    const scoped = root && new Map(Array.from(root.querySelectorAll<HTMLElement>('[id]'), node => [node.id, node]))
    const headings = items.flatMap(({ id }) => {
      const node = scoped ? scoped.get(id) : doc.getElementById(id)
      return node ? [node] : []
    })
    let frame: number | undefined
    function update() {
      frame = undefined
      const line = (root?.getBoundingClientRect().top ?? 0) + offset
      const bottom = port.scrollHeight > port.clientHeight &&
        port.scrollTop + port.clientHeight >= port.scrollHeight - 1
      let current = headings[0]
      if (bottom) current = headings[headings.length - 1]
      else for (const node of headings) {
        if (node.getBoundingClientRect().top > line) break
        current = node
      }
      setActive(current?.id)
    }
    function schedule() {
      if (frame === undefined) frame = view.requestAnimationFrame(update)
    }
    function jump() {
      let hash = view.location.hash.slice(1)
      try { hash = decodeURIComponent(hash) } catch { /* Literal percent in an anchor. */ }
      if (hash && headings.some(node => node.id === hash)) setActive(hash)
      else update()
    }
    // Scrolling works even on engines without IntersectionObserver. The
    // observer also catches reflows from late-loading illustrations.
    const observer = view.IntersectionObserver && new view.IntersectionObserver(schedule, { root })
    for (const node of headings) observer?.observe(node)
    jump()
    target.addEventListener('scroll', schedule, { passive: true })
    view.addEventListener('resize', schedule)
    view.addEventListener('hashchange', jump)
    return () => {
      if (frame !== undefined) view.cancelAnimationFrame(frame)
      observer?.disconnect()
      target.removeEventListener('scroll', schedule)
      view.removeEventListener('resize', schedule)
      view.removeEventListener('hashchange', jump)
    }
  }, [items, scrollRoot, offset])
  return active
}

export interface PageOutlineProps extends ScrollSpyOptions {
  title?: React.ReactNode
  activeId?: string
  onSelectItem?(item: PageOutlineItem, event: React.MouseEvent<HTMLAnchorElement>): void
  minItems?: number
}

function Outline({ items, title = 'On this page', activeId, onSelectItem, scrollRoot, offset }: PageOutlineProps) {
  const rail = React.useRef<HTMLElement>(null)
  const id = React.useId()
  const observed = useScrollSpy({ items, scrollRoot, offset })
  const current = activeId ?? observed
  React.useEffect(() => { revealCurrent(rail.current!) }, [current, items])
  return <nav className="ac-PageOutline" data-ac="PageOutline" ref={rail} aria-labelledby={id}>
    <div className="ac-PageOutline-title" id={id}>{title}</div>
    {items.map(item => <a key={item.id} className="ac-PageOutline-item" href={'#' + encodeURIComponent(item.id)}
      data-level={item.level ?? 2} aria-current={item.id === current ? 'location' : undefined}
      onClick={event => onSelectItem?.(item, event)}>{item.title}</a>)}
  </nav>
}

export function PageOutline(props: PageOutlineProps) {
  return props.items.length < (props.minItems ?? 2) ? null : <Outline {...props} />
}
