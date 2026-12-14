import * as React from 'react'
import type { DismissOptions } from './types.js'

// A boundary records logical ancestry even when its DOM lives in another portal.
export const Boundary = React.createContext<readonly symbol[]>([])
export const ModalPlane = React.createContext(false)
export const layoutEffect = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect

type Entry = { path: readonly symbol[]; current(): DismissOptions }
const documents = new WeakMap<Document, Entry[]>()

function above(candidate: Entry, current: Entry) {
  const ancestor = (a: Entry, b: Entry) =>
    a.path.length < b.path.length && a.path.every((id, index) => id === b.path[index])
  if (ancestor(candidate, current)) return false
  if (ancestor(current, candidate)) return true
  const a = candidate.current().layerRef.current?.closest('.ac-Portal')
  const b = current.current().layerRef.current?.closest('.ac-Portal')
  if (a && b && a !== b && a.parentNode === b.parentNode) {
    return Boolean(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)
  }
  return true
}

export function topLayer(doc: Document) {
  let top: Entry | undefined
  for (const entry of documents.get(doc) ?? []) {
    if (entry.current().layerRef.current && (!top || above(entry, top))) top = entry
  }
  return top?.current()
}

export function registerLayer(doc: Document, entry: Entry) {
  let layers = documents.get(doc)
  if (!layers) {
    layers = []
    documents.set(doc, layers)
    doc.addEventListener('keydown', escape)
    doc.addEventListener('pointerdown', outside)
  }
  layers.push(entry)
  return () => {
    layers.splice(layers.indexOf(entry), 1)
    if (layers.length) return
    documents.delete(doc)
    doc.removeEventListener('keydown', escape)
    doc.removeEventListener('pointerdown', outside)
  }
}

function escape(this: Document, event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  const layer = topLayer(this)
  if (!layer || layer.disabled) return
  event.preventDefault()
  layer.onDismiss('escape')
}

function outside(this: Document, event: PointerEvent) {
  const layer = topLayer(this)
  if (!layer || layer.disabled || event.defaultPrevented) return
  const path = event.composedPath()
  if ([layer.layerRef.current, layer.triggerRef?.current].some(node => node && path.includes(node))) return
  layer.onDismiss('outside')
}
