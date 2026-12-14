'use client'

import { useRef, useState } from 'react'
import { Button, FocusScope, LayerStack, Portal, useDismiss } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import './App.css'

function DiscardLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-PreviewBackdrop">
    <div className="ac-PreviewPanel" ref={ref} role="dialog" aria-modal="true" aria-label="Discard changes">
      <FocusScope>
        <p className="ac-PreviewTitle">Discard the unsaved notes?</p>
        <p className="ac-PreviewBody">Escape closes only this layer and returns focus to the control that opened it.</p>
        <Button onClick={close}>Keep editing</Button>
      </FocusScope>
    </div>
  </div></Portal>
}

function PreviewLayer({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-PreviewBackdrop">
    <div className="ac-PreviewPanel" ref={ref} role="dialog" aria-modal="true" aria-label="Preview">
      <FocusScope initialFocusRef={closeRef}>
        <p className="ac-PreviewTitle">Page preview</p>
        <p className="ac-PreviewBody">
          This panel is portaled to the document body and keeps the light, compact scope of the section it was opened from.
        </p>
        <Button ref={closeRef} onClick={close}>Close preview</Button>
        <Button variant="ghost" onClick={() => setConfirming(true)}>Discard changes</Button>
      </FocusScope>
      {confirming && <LayerStack><DiscardLayer close={() => setConfirming(false)} /></LayerStack>}
    </div>
  </div></Portal>
}

export default function App() {
  const [open, setOpen] = useState(false)
  return <section className="ac-PreviewScope" data-theme="light" data-density="compact">
    <p className="ac-PreviewNote">This section pins the light theme and the compact density; the layers opened from it inherit both.</p>
    <Button onClick={() => setOpen(true)}>Open preview</Button>
    {open && <LayerStack><PreviewLayer close={() => setOpen(false)} /></LayerStack>}
  </section>
}
