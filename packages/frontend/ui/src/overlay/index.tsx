import * as React from 'react'
import { createPortal } from 'react-dom'
import type { DismissOptions, LayerStackProps, PortalProps } from './types.js'
import { Boundary, ModalPlane, layoutEffect, registerLayer } from './stack.js'
export { FocusScope } from './focus-scope.js'

export function Portal(props: PortalProps): React.ReactElement | null {
  const marker = React.useRef<HTMLTemplateElement>(null)
  const [host, setHost] = React.useState<HTMLElement | null>(null)
  const modal = React.useContext(ModalPlane)
  // Remove the host after descendant layout cleanup can inspect activeElement.
  React.useEffect(() => {
    const origin = marker.current!
    const container = props.container ?? origin.ownerDocument.body
    const wrapper = container.ownerDocument.createElement('div')
    wrapper.className = 'ac-Portal'
    wrapper.dataset.ac = 'Portal'
    if (modal) wrapper.dataset.plane = 'modal'
    container.appendChild(wrapper)
    setHost(wrapper)
    return () => { wrapper.remove() }
  }, [props.container, modal])
  layoutEffect(() => {
    if (!host) return
    const source = props.scopeRef?.current ?? marker.current?.parentElement
    const sync = () => {
      for (const attribute of ['data-theme', 'data-density', 'data-ac-touch']) {
        const selector = '[' + attribute + ']'
        let value = source?.closest(selector)?.getAttribute(attribute) ?? null
        if (attribute !== 'data-ac-touch' && value === null && host.parentElement?.closest(selector)) {
          value = attribute === 'data-theme' ? 'dark' : 'comfortable'
        }
        if (value === host.getAttribute(attribute)) continue
        if (value === null) host.removeAttribute(attribute)
        else host.setAttribute(attribute, value)
      }
    }
    sync()
    const observer = new MutationObserver(sync)
    for (const origin of [source, host.parentElement]) {
      for (let node = origin; node; node = node.parentElement) {
        observer.observe(node, { attributes: true, attributeFilter: ['data-theme', 'data-density', 'data-ac-touch'] })
      }
    }
    return () => observer.disconnect()
  })
  return <><template ref={marker} />{host && createPortal(props.children, host)}</>
}

export function LayerStack({ children }: LayerStackProps): React.ReactElement {
  const parent = React.useContext(Boundary)
  const path = React.useMemo(() => [...parent, Symbol()], [parent])
  return <Boundary.Provider value={path}>{children}</Boundary.Provider>
}

export function useDismiss(options: DismissOptions): void {
  const path = React.useContext(Boundary)
  const latest = React.useRef(options)
  layoutEffect(() => { latest.current = options })
  layoutEffect(() => {
    if (!options.open) return
    const doc = options.layerRef.current?.ownerDocument ?? options.triggerRef?.current?.ownerDocument ?? document
    return registerLayer(doc, { path, current: () => latest.current })
  }, [options.open, options.layerRef, options.triggerRef, path])
}
