import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { validateSchema } from '../src/schemas.js'
import type { SchemaName } from '../src/schemas.js'
import { root } from './data.js'

const directory = join(root, 'schemas/golden-vectors/rsi-v1')
const targets = ['cli-envelope', 'cli-envelope', 'rsi-ontology', 'rsi-task',
  'rsi-task', 'rsi-eval', 'rsi-release', 'rsi-release'] as const
const filenames = readdirSync(directory).filter(f => f.endsWith('.json')).sort()
const vectors = filenames.map(file =>
  JSON.parse(readFileSync(join(directory, file), 'utf8')))

it('validates every interoperability record against its offline schema', () => {
  expect(filenames.map(file => file.slice(0, 2))).toEqual(
    Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')),
  )
  expect(vectors.slice(0, 8).map(v => v.schema)).toEqual(targets.map(name => name + '.v1.json'))
  for (const [index, vector] of vectors.entries()) {
    const target = index < targets.length ? targets[index] : 'rsi-evolution'
    expect(vector.schema).toBe(target + '.v1.json')
    expect(vector.records.length).toBeGreaterThan(0)
    for (const record of vector.records) validateSchema(target, record)
  }
})

it('requires four distinct blind-test arms and aggregate-only sealed evidence', () => {
  const [comparison] = vectors.at(-1).records
  const [incumbent, ...others] = comparison.arms
  expect(() => validateSchema('rsi-evolution', {
    ...comparison, arms: [others[0], ...others],
  })).toThrow()
  expect(() => validateSchema('rsi-evolution', {
    ...incumbent.sealed_holdout, case_ids: ['hidden'],
  })).toThrow()
})

it('accepts envelopes emitted by the catalog CLI on both success and failure', async () => {
  const { runCli } = await import(join(root, 'tooling/cli/src/index.ts'))
  for (const args of [['--version'], ['show'], ['list', '--release-dir', join(directory, 'absent')]]) {
    let output = ''
    const code = await runCli([...args, '--json'], { env: {}, stdout: { write: (s: string) => { output += s } } })
    const body = JSON.parse(output)
    validateSchema('cli-envelope', body)
    expect(body.exitCode).toBe(code)
  }
})

it('preserves the durable cursor across a heartbeat, disconnect and terminal close', () => {
  const { records, connections } = vectors[4]
  for (const connection of connections) {
    const cursor = Math.max(connection.after_seq, Number(connection.headers['Last-Event-ID'] ?? 0))
    const received = []
    for (const frame of connection.frames as string[]) {
      expect(frame.endsWith('\n\n')).toBe(true)
      const event = /^event: (.+)$/m.exec(frame)![1]
      const id = /^id: (.+)$/m.exec(frame)?.[1]
      const data = JSON.parse(/^data: (.+)$/m.exec(frame)![1])
      if (event === 'heartbeat') {
        expect(id).toBeUndefined()
      } else {
        expect(Number(id)).toBe(data.seq)
        expect(event).toBe(data.type)
        validateSchema('rsi-task', data)
        received.push(data)
      }
    }
    const tail = records.filter((e: { seq: number }) => e.seq > cursor)
    if (connection.close === 'disconnect') {
      expect(received).toEqual(tail.slice(0, 1))
    } else {
      expect(received).toEqual(tail)
      expect(received.at(-1)?.type).toBe('terminal')
    }
  }
})

it.each([
  ['cli-envelope', 0, 0, { source: { mode: 'host' } }],
  ['cli-envelope', 0, 0, { diagnostics: [{ code: 400 }] }],
  ['cli-envelope', 0, 1, { exitCode: 0 }],
  ['cli-envelope', 1, 0, { error: { code: 'IDEMPOTENCY_MISMATCH', retryable: 'yes' } }],
  ['cli-envelope', 1, 1, { exitCode: 2 }],
  ['rsi-ontology', 2, 1, { relative_uri: '../escape' }],
  ['rsi-ontology', 2, 3, { base_revision: undefined }],
  ['rsi-task', 3, 1, { fence: -1 }],
  ['rsi-task', 3, 1, { status: 'done' }],
  ['rsi-task', 3, 2, { seq: 0 }],
  ['rsi-task', 3, 5, { deadline_at: 'tomorrow' }],
  ['rsi-eval', 5, 3, { verdict: 'skipped' }],
  ['rsi-eval', 5, 7, { min_coverage: 2 }],
  ['rsi-release', 6, 0, { material_sha256: 'abc' }],
  ['rsi-release', 7, 3, { state: 'UNKNOWN' }],
  ['rsi-release', 7, 5, { expected_target_digest: undefined }],
] as const)('rejects invalid %s fields in vector %i record %i', (schema: SchemaName, vector, record, changes) => {
  const value = JSON.parse(JSON.stringify({ ...vectors[vector].records[record], ...changes }))
  expect(() => validateSchema(schema, value)).toThrow()
})
