import { useState } from 'react'
import { ChatComposer } from '@ancrel/workspace'

export function Sample({ compact }: { compact: boolean }) {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState('')
  return <>
    <ChatComposer compact={compact} label="Build note" value={draft} onValueChange={setDraft}
      onSend={value => { setSent(value); setDraft('') }} />
    <output>{sent}</output>
  </>
}
