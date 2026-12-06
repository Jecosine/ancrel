import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { decodeSse } from '@ancrel/client-core'

export function Sample({ message }: { message: string }) {
  const [result, setResult] = useState('')
  async function decode() {
    const body = new Response('id: 7\ndata: ' + message.replaceAll('\n', '\ndata: ') + '\n\n').body!
    for await (const frame of decodeSse(body)) setResult(frame.id + ' · ' + frame.data)
  }
  return <><Button size="sm" onClick={decode}>Decode frame</Button><output>{result}</output></>
}
