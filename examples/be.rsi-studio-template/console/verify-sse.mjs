// Run against a live local host. Both disconnects split an actual socket response mid-frame.
import assert from 'node:assert/strict'
import { createHttpClient, subscribe } from '@ancrel/client-core'

const origin = process.env.PROMPT_STUDIO_URL || 'http://127.0.0.1:8765'
const client = createHttpClient({baseUrl: origin + '/api/v1/'})
const post = data => ({method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data)})
const draft = await client.json('drafts', post({}))
const { receipt } = await client.json('evals', post({draft_id: draft.draft_id}))
const path = 'tasks/' + receipt.task_id + '/events'
const { events } = await client.json(path)
const attempts = []
const signal = AbortSignal.timeout(10000)

async function interruptedFetch(url, init) {
  const cutAt = [2, events.at(-1).seq][attempts.length]
  attempts.push(new Headers(init.headers).get('Last-Event-ID'))
  const abort = new AbortController()
  const response = await fetch(url, {...init, signal: AbortSignal.any([signal, abort.signal])})
  assert.equal(response.status, 200)
  if (!cutAt) return response
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''
  return new Response(new ReadableStream({
    async pull(controller) {
      while (!buffer.includes('\n\n')) {
        const chunk = await reader.read()
        if (chunk.done) { controller.close(); return }
        buffer += decoder.decode(chunk.value, {stream:true})
      }
      const boundary = buffer.indexOf('\n\n') + 2
      const frame = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary)
      if (frame.startsWith('id: ' + cutAt + '\n')) {
        controller.enqueue(encoder.encode(frame.slice(0, frame.indexOf('data:'))))
        abort.abort()
        controller.close()
      } else controller.enqueue(encoder.encode(frame))
    },
    cancel() { abort.abort() },
  }), {headers:response.headers})
}

const replay = []
for await (const frame of subscribe({url: origin + '/api/v1/' + path, signal,
  client:{fetch:interruptedFetch}, commitCursor:'on-dispatch', onUnexpectedEof:'reconnect',
  isTerminal:f => f.event === 'terminal', backoff:{initialMs:10,maxMs:30}})) {
  if (frame.event !== 'heartbeat') replay.push(JSON.parse(frame.data))
}
assert.deepEqual(replay, events)
assert.deepEqual(attempts,[null,'1',String(events.at(-1).seq - 1)])
console.log('Replayed ' + events.length + ' durable events across two socket disconnects.')
