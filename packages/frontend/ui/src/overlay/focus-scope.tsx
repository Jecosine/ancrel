import * as React from 'react'
import { tabStops } from './focus.js'
import { layoutEffect } from './stack.js'
import type { FocusScopeProps } from './types.js'

interface Scope {
  root: React.RefObject<HTMLDivElement | null>
  parent: Scope | null
  trapped: boolean
  restore: boolean
  previous: Element | null
}

const Parent = React.createContext<Scope | null>(null)
const documents = new WeakMap<Document, Scope[]>()

function descendsFrom(scope: Scope, ancestor: Scope) {
  for (let parent = scope.parent; parent; parent = parent.parent) {
    if (parent === ancestor) return true
  }
  return false
}

export const FocusScope = React.forwardRef<HTMLDivElement, FocusScopeProps>(function FocusScope(
  { children, trapped = true, restoreFocus = true, initialFocusRef }, ref,
) {
  const root = React.useRef<HTMLDivElement>(null)
  const parent = React.useContext(Parent)
  const scope = React.useMemo<Scope>(() => ({ root, parent, trapped: true, restore: true, previous: null }), [parent])
  const initial = React.useRef(initialFocusRef)
  const [beforeMount] = React.useState(() => typeof document === 'undefined' ? null : document.activeElement)
  React.useImperativeHandle(ref, () => root.current!, [])
  layoutEffect(() => {
    scope.trapped = trapped
    scope.restore = restoreFocus
    initial.current = initialFocusRef
  })
  layoutEffect(() => {
    const node = root.current!
    const doc = node.ownerDocument
    const stack = documents.get(doc) ?? []
    documents.set(doc, stack)
    const child = stack.findIndex(other => descendsFrom(other, scope))
    if (child < 0) {
      // Descendant autoFocus runs before this layout effect.
      scope.previous = node.contains(doc.activeElement) && beforeMount?.ownerDocument === doc
        ? beforeMount : doc.activeElement
      stack.push(scope)
      const requested = initial.current?.current
      const target = requested && node.contains(requested) ? requested : tabStops(node)[0] ?? node
      target.focus()
    } else {
      // React commits nested layout effects from the inside out.
      scope.previous = stack[child].previous
      stack[child].previous = node
      stack.splice(child, 0, scope)
    }

    const onTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return
      const extensions: HTMLElement[] = []
      let owner: Scope | null = stack.at(-1) ?? null
      while (owner && !owner.trapped) {
        if (owner.root.current) extensions.unshift(owner.root.current)
        owner = owner.parent
      }
      if (owner !== scope) return
      // The active non-modal child may be in a portal outside the modal's DOM.
      const stops = [...new Set([node, ...extensions].flatMap(tabStops))]
      const index = stops.findIndex(stop => stop === doc.activeElement)
      const next = index + (event.shiftKey ? -1 : 1)
      if (!extensions.length && index >= 0 && next >= 0 && next < stops.length) return
      event.preventDefault()
      const target = index < 0 ? (event.shiftKey ? stops.at(-1) : stops[0])
        : stops[(next + stops.length) % stops.length]
      ;(target ?? node).focus()
    }
    doc.addEventListener('keydown', onTab)
    return () => {
      doc.removeEventListener('keydown', onTab)
      const wasTop = stack.at(-1) === scope
      stack.splice(stack.indexOf(scope), 1)
      // A controlled close may remove an entire branch in a single commit.
      for (const other of stack) {
        if (node.contains(other.previous)) other.previous = scope.previous
      }
      if (!stack.length) documents.delete(doc)
      const previous = scope.previous
      if (wasTop && scope.restore && (scope.trapped || node.contains(doc.activeElement)) &&
          previous && 'focus' in previous && previous.isConnected) {
        (previous as HTMLElement).focus()
      }
    }
  }, [scope, beforeMount])
  return <Parent.Provider value={scope}>
    <div ref={root} tabIndex={-1} className="ac-FocusScope" data-ac="FocusScope">{children}</div>
  </Parent.Provider>
})
