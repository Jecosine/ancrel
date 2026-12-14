'use client'

import { useEffect, useState } from 'react'
import { Button } from '@ancrel/ui'
import readUpdates from '../../../../examples/fe.client-core/App'

export default function ClientCoreDemo() {
  const [ready, setReady] = useState(false)
  const [messages, setMessages] = useState<string[]>([])
  useEffect(() => { setReady(true) }, [])

  async function resume() {
    const result = await readUpdates({
      baseUrl: 'https://example.test/',
      fetch: async url => new URL(String(url)).pathname === '/snapshot'
        ? Response.json({ cursor: '6', messages: ['Before'] })
        : new Response('id: 7\nevent: message\ndata: After\n\nevent: done\ndata: complete\n\n'),
    })
    setMessages(result)
  }
  return <><Button disabled={!ready} onClick={resume}>Resume example feed</Button><output>{messages.join(' → ')}</output></>
}
