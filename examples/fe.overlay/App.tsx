'use client'

import { useRef, useState } from 'react'
import { Button, FocusScope, LayerStack, Portal, useDismiss } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import './App.css'

function Preview({ close }: { close(): void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDismiss({ open: true, layerRef: ref, onDismiss: close })
  return <Portal><div className="ac-PreviewBackdrop">
    <div className="ac-PreviewPanel" ref={ref} role="dialog" aria-modal="true" aria-label="Preview">
      <FocusScope>
        <p>Page preview</p>
        <Button onClick={close}>Close preview</Button>
      </FocusScope>
    </div>
  </div></Portal>
}

export default function App() {
  const [open, setOpen] = useState(false)
  return <section data-theme="light" data-density="compact">
    <Button onClick={() => setOpen(true)}>Open preview</Button>
    {open && <LayerStack><Preview close={() => setOpen(false)} /></LayerStack>}
  </section>
}
