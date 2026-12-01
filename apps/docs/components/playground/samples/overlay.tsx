import { useRef, useState } from 'react'
import { Button, FocusScope, Portal } from '@ancrel/ui'

export function Sample({ message }: { message: string }) {
  const mount = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <Button onClick={() => setOpen(true)}>Preview in portal</Button>
    <div ref={mount} />
    {open && <Portal container={mount.current}><FocusScope trapped={false}>
      <aside aria-label="Portal preview"><p>{message}</p>
        <Button onClick={() => setOpen(false)}>Close preview</Button></aside>
    </FocusScope></Portal>}
  </>
}
