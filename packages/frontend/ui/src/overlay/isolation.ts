// One lock per document. Recalculate ownership on every close, including
// out-of-order unmounts. Leave inert attributes owned by the host untouched.
function lock(doc: Document) {
  const { body } = doc
  const overflow = body.style.overflow
  body.style.overflow = 'hidden'
  const layers: Element[] = []
  const isolated = new Set<Element>()
  function sync() {
    const top = layers.at(-1)
    for (const node of body.children) {
      // Child portals (e.g. a popover) follow their modal in document order.
      const above = top && node.matches('.ac-Portal[data-plane="modal"]') &&
        (top.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
      if (!top || node === top || above) {
        if (isolated.delete(node)) node.removeAttribute('inert')
      } else if (!node.hasAttribute('inert')) {
        node.setAttribute('inert', '')
        isolated.add(node)
      }
    }
  }
  const observer = new MutationObserver(sync)
  observer.observe(body, { childList: true })
  return (host: Element) => {
    layers.push(host)
    sync()
    return () => {
      layers.splice(layers.indexOf(host), 1)
      sync()
      if (layers.length) return
      observer.disconnect()
      for (const node of isolated) node.removeAttribute('inert')
      body.style.overflow = overflow
      locks.delete(doc)
    }
  }
}

const locks = new WeakMap<Document, ReturnType<typeof lock>>()

export function isolate(panel: HTMLElement) {
  const doc = panel.ownerDocument
  const acquire = locks.get(doc) ?? lock(doc)
  locks.set(doc, acquire)
  return acquire(panel.closest('.ac-Portal')!)
}
