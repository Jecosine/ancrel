import * as React from 'react'
import { X } from '@ancrel/icons'
import { Button } from '../button/index.js'
import type { DialogProps } from '../dialog/types.js'
import { FocusScope, LayerStack, Portal, useDismiss } from './index.js'
import { isolate } from './isolation.js'
import { layoutEffect, ModalPlane, topLayer } from './stack.js'

interface ModalProps extends DialogProps {
  component: 'Dialog' | 'Drawer' | 'BottomSheet'
  side?: 'left' | 'right' | 'bottom'
  modal?: boolean
  closeLabel?: string
  handle?: React.ReactNode
  detent?: string
  headerRef?: React.Ref<HTMLDivElement>
  safeAreaRef?: React.Ref<HTMLDivElement>
}

const Panel = React.forwardRef<HTMLDivElement, ModalProps>(function Panel(
  { component, side, title, description, footer, children, busy = false, onOpenChange, className,
    modal = true, closeLabel = 'Close', handle, detent, headerRef, safeAreaRef }, ref,
) {
  const panel = React.useRef<HTMLDivElement>(null)
  React.useImperativeHandle(ref, () => panel.current!, [])
  const titleId = React.useId()
  const descriptionId = React.useId()
  const bottom = side === 'bottom'
  const peek = detent === 'peek'
  useDismiss({ open: true, layerRef: panel, disabled: busy, onDismiss(reason) {
    if (modal || reason === 'escape') onOpenChange(false)
  } })
  layoutEffect(() => {
    if (modal) return isolate(panel.current!)
  }, [modal])

  const content = <>
    {description != null && <div className="ac-ModalDescription" id={descriptionId}>{description}</div>}
    {children}
  </>
  const dialog = (
    <div ref={panel} className={[`ac-${component}`, className].filter(Boolean).join(' ')} data-ac={component}
      data-side={side} data-detent={detent} role="dialog" aria-modal={modal || undefined} aria-busy={busy || undefined}
      aria-labelledby={titleId} aria-describedby={description != null ? descriptionId : undefined}>
      <FocusScope trapped={modal}>
        {handle}
        <div ref={headerRef} className="ac-ModalHeader">
          <h2 className="ac-ModalTitle" id={titleId}>{title}</h2>
          <Button variant="ghost" aria-label={closeLabel} disabled={busy} onClick={() => onOpenChange(false)}>
            <X size={16} />
          </Button>
        </div>
        {bottom ? <div className="ac-ModalBody" hidden={peek}>{content}</div> : content}
        {footer != null && !peek && <div className="ac-ModalFooter">{footer}</div>}
        {bottom && <div ref={safeAreaRef} className="ac-ModalSafeArea" aria-hidden="true" />}
      </FocusScope>
    </div>
  )
  if (!modal) return dialog
  return (
    <div className={`ac-Backdrop ac-${component}Backdrop`} data-side={side} onClick={event => {
      // Pointer presses are handled by useDismiss. Also accept synthesized backdrop activation.
      if (event.detail === 0 && event.target === event.currentTarget && !busy &&
          topLayer(event.currentTarget.ownerDocument)?.layerRef === panel) onOpenChange(false)
    }}>{dialog}</div>
  )
})

export const Modal = React.forwardRef<HTMLDivElement, ModalProps>(function Modal(props, ref) {
  const parentModal = React.useContext(ModalPlane)
  if (!props.open) return null
  return <LayerStack>
    <ModalPlane.Provider value={parentModal || props.modal !== false}>
      <Portal><Panel {...props} ref={ref} /></Portal>
    </ModalPlane.Provider>
  </LayerStack>
})
