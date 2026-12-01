import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { useImeSafeSubmit, type SendShortcut } from '@ancrel/workspace/keyboard'

export function Sample({ shortcut }: { shortcut: SendShortcut }) {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState('')
  function send() {
    setSent(draft)
    setDraft('')
  }
  const handlers = useImeSafeSubmit(shortcut, send)
  return <div><label>Message <textarea {...handlers} value={draft} onChange={e => setDraft(e.target.value)} /></label>
    <Button onClick={send}>Send</Button> <output aria-label="Sent message">{sent}</output></div>
}
