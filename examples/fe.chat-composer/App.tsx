'use client'

import { useState } from 'react'
import { ChatComposer } from '@ancrel/workspace'

export default function App() {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  return <>
    <ChatComposer label="Message" placeholder="Write a message" value={draft} onValueChange={setDraft}
      busy={sending} onSend={text => { setMessage(text); setDraft(''); setSending(true) }}
      onInterrupt={() => setSending(false)} leading={<span>{draft.length} characters</span>} />
    <output aria-label="Delivery">{sending ? 'Sending' : 'Idle'}</output>
    <p>{message}</p>
  </>
}
