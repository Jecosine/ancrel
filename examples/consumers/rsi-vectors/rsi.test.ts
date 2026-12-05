import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { decodeSse, subscribe } from '@ancrel/client-core'
import { expect, it } from 'vitest'
import { compileSchemas, type SchemaName } from '../../../tooling/catalog/src/schemas'

const directory = fileURLToPath(new URL('../../../schemas/golden-vectors/rsi-v1/', import.meta.url))
const files = readdirSync(directory).filter(name => name.endsWith('.json')).sort()
const schemas = ['cli-envelope', 'cli-envelope', 'rsi-ontology', 'rsi-task', 'rsi-task',
  'rsi-eval', 'rsi-release', 'rsi-release',
  'rsi-evolution', 'rsi-evolution', 'rsi-evolution', 'rsi-evolution'] satisfies SchemaName[]
const validate = compileSchemas()
const readVector = (name: string) => JSON.parse(readFileSync(join(directory, name), 'utf8'))

it('covers the twelve shared Draft 2020-12 vectors', () => {
  expect(files.map(name => Number(name.slice(0, 2)))).toEqual(Array.from({ length: 12 }, (_, i) => i + 1))
})
it.each(files)('validates all wire records in %s', name => {
  const { schema, records } = readVector(name)
  const target = schemas[files.indexOf(name)]
  expect(schema).toBe(target + '.v1.json')
  expect(records.length).toBeGreaterThan(0)
  for (const record of records) validate(target, record, name)
})

type Connection = { after_seq: number; headers: Record<string, string>; frames: string[]; close: string }
const { records, connections }: { records: { seq: number; type: string }[]; connections: Connection[] } =
  readVector('05-sse-cursor-resume.json')
const cursor = (c: Connection) => Math.max(c.after_seq, Number(c.headers['Last-Event-ID'] ?? 0))

it('decodes every Python connection including the query-ahead replay', async () => {
  for (const connection of connections) {
    const observed = []
    for (const wire of connection.frames) {
      const frames = await Array.fromAsync(decodeSse(new Response(wire).body!))
      expect(frames).toHaveLength(1)
      const [frame] = frames
      if (frame.event === 'heartbeat') {
        expect(wire).not.toMatch(/^id:/m)
        expect(frame.id).toBeUndefined()
        continue
      }
      const data = JSON.parse(frame.data)
      expect(frame.id).toBe(String(data.seq))
      expect(frame.event).toBe(data.type)
      observed.push(data)
    }
    const tail = records.filter(record => record.seq > cursor(connection))
    expect(observed).toEqual(connection.close === 'disconnect' ? tail.slice(0, 1) : tail)
  }
})

it('reconnects after the heartbeat and dispatches each durable record once through terminal close', async () => {
  const requests: { after: string | null; lastId: string | null }[] = []
  const signal = AbortSignal.timeout(3000)
  const frames = await Array.fromAsync(subscribe({
    url: 'https://studio.example/events?after_seq=0',
    client: { baseUrl: 'https://studio.example', fetch: async (input, init) => {
      const url = new URL(String(input))
      const lastId = new Headers(init?.headers).get('Last-Event-ID')
      requests.push({ after: url.searchParams.get('after'), lastId })
      const connection = connections.find(c => c.after_seq === Number(url.searchParams.get('after_seq')) &&
        (c.headers['Last-Event-ID'] ?? null) === lastId)
      if (!connection || requests.length > 2) return new Response(null, { status: 409 })
      return new Response(connection.frames.join(''), { headers: { 'content-type': 'text/event-stream' } })
    } },
    commitCursor: 'on-dispatch', onUnexpectedEof: 'reconnect', backoff: { initialMs: 0 },
    isTerminal: frame => frame.event === 'terminal', signal,
  }))
  expect(signal.aborted).toBe(false)
  expect(requests).toEqual([{ after: null, lastId: null }, { after: '1', lastId: '1' }])
  expect(frames.map(f => f.event)).toEqual(['state_changed', 'heartbeat', 'progress', 'terminal'])
  expect(frames.filter(f => f.event !== 'heartbeat').map(f => JSON.parse(f.data))).toEqual(records)
})
