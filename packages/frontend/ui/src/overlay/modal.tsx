import * as React from 'react'
import { Button } from '../button/index.js'
import type { DialogProps } from '../dialog/types.js'
import { FocusScope, LayerStack, Portal, useDismiss } from './index.js'
import { ModalPlane, topLayer } from './stack.js'

interface ModalProps extends DialogProps {
  component: 'Dialog' | 'Drawer'
  side?: 'left' | 'right'
}

const Panel = React.forwardRef<HTMLDivElement, ModalProps>(function Panel(
  { component, side, title, description, footer, children, busy = false, onOpenChange, className }, ref,
) {
  const panel = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => panel.current!, [])
  const titleId = React.useId()
  const descriptionId = React.useId()
  useDismiss({ open: true, layerRef: panel, disabled: busy, onDismiss: () => onOpenChange(false) })
  return (
    <div className={`ac-Backdrop ac-${component}Backdrop`} data-side={side} onClick={event => {
      // Pointer presses are handled by useDismiss. Also accept synthesized backdrop activation.
      if (event.detail === 0 && event.target === event.currentTarget && !busy &&
          topLayer(event.currentTarget.ownerDocument)?.layerRef === panel) onOpenChange(false)
    }}>
      <div ref={panel} className={[`ac-${component}`, className].filter(Boolean).join(' ')} data-ac={component}
        data-side={side} role="dialog" aria-modal="true" aria-busy={busy || undefined}
        aria-labelledby={titleId} aria-describedby={description != null ? descriptionId : undefined}>
        <FocusScope>
          <div className="ac-ModalHeader">
            <h2 className="ac-ModalTitle" id={titleId}>{title}</h2>
            <Button variant="ghost" aria-label="Close" disabled={busy} onClick={() => onOpenChange(false)}>×</Button>
          </div>
          {description != null && <div className="ac-ModalDescription" id={descriptionId}>{description}</div>}
          {children}
          {footer != null && <div className="ac-ModalFooter">{footer}</div>}
        </FocusScope>
      </div>
    </div>
  )
})

export const Modal = React.forwardRef<HTMLDivElement, ModalProps>(function Modal(props, ref) {
  if (!props.open) return null
  return <LayerStack><ModalPlane.Provider value={true}><Portal><Panel {...props} ref={ref} /></Portal></ModalPlane.Provider></LayerStack>
})
