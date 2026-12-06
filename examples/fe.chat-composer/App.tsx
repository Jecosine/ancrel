'use client'

import { useState } from 'react'
import { ChatComposer } from '@ancrel/workspace'
import './example.css'

interface SentMessage {
  id: number
  text: string
}

export default function App() {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [messages, setMessages] = useState<readonly SentMessage[]>([])
  return <div className="ac-ComposerExample">
    <ChatComposer label="Message" placeholder="Ask about build #1282" value={draft} onValueChange={setDraft}
      busy={sending} onSend={text => { setMessages(current => [...current, { id: current.length + 1, text }]); setDraft(''); setSending(true) }}
      onInterrupt={() => setSending(false)}
      leading={<span className="ac-ComposerExample-meta">{draft.length} characters</span>}
      trailing={<span className="ac-ComposerExample-meta">Shift+Enter for a new line</span>} />
    <div className="ac-ComposerExample-delivery">
      <output aria-label="Delivery">{sending ? 'Sending' : 'Idle'}</output>
    </div>
    <ol className="ac-ComposerExample-messages" aria-label="Sent messages">
      {messages.map(message => <li key={message.id}>{message.text}</li>)}
    </ol>
  </div>
}
