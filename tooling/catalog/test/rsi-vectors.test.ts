import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { schemaNames, validateSchema } from '../src/schemas.js'
import type { SchemaName } from '../src/schemas.js'
import { root } from './data.js'

const directory = join(root, 'schemas/golden-vectors/rsi-v1')
interface Entry { id: string; file: string; $schema: string; recordKinds: string[] }
const manifest: { version: number; vectors: Entry[] } = JSON.parse(
  readFileSync(join(root, 'tooling/catalog/rsi-vectors-manifest.json'), 'utf8'))

function loadVectors(entries: Entry[]) {
  const files = new Set(readdirSync(directory).filter(file => /\.(?:ndjson|json)$/.test(file)))
  const vectors = new Map()
  for (const { id, file, $schema, recordKinds } of entries) {
    if (!id || vectors.has(id)) throw new Error('Duplicate or missing vector id: ' + id)
    if (!files.delete(file)) throw new Error('Missing or duplicate vector file: ' + file)
    const target = schemaNames.find(name => name + '.v1.json' === $schema)
    if (!target) throw new Error('Unknown schema: ' + $schema)
    const source = readFileSync(join(directory, file), 'utf8')
    const payloads = file.endsWith('.ndjson') ? source.trim().split(/\r?\n/).map(line => JSON.parse(line)) : [JSON.parse(source)]
    const records = payloads.flatMap(payload => {
      // v1 wrappers call the declaration "schema". Check both spellings if present.
      const declarations = ['$schema', 'schema'].filter(key => Object.hasOwn(payload, key))
      if (!declarations.length || declarations.some(key => payload[key] !== $schema)) throw new Error(file + ': mismatched schema')
      if (!Array.isArray(payload.records)) throw new Error(file + ': missing records')
      return payload.records
    })
    if (!records.length || records.length !== recordKinds.length) throw new Error(file + ': record count mismatch')
    for (const [index, record] of records.entries()) {
      const kind = recordKinds[index]
      validateSchema(target, record, file)
      if (target === 'cli-envelope') expect(kind).toBe('CliEnvelope')
      else {
        if (!kind) throw new Error(file + ': missing record kind')
        validateSchema(target, record, file, kind)
      }
    }
    vectors.set(id, { ...payloads[0], records })
  }
  if (files.size) throw new Error('Undeclared vectors: ' + [...files])
  return vectors
}

const vectors = loadVectors(manifest.vectors)
it('validates all declared records independently of manifest order', () => {
  expect(manifest.version).toBe(1)
  expect(loadVectors([...manifest.vectors].reverse())).toEqual(vectors)
})

it('rejects duplicate IDs, missing or unlisted files, schema conflicts and incorrect record kinds', () => {
  const entries = manifest.vectors
  const first = entries.find(entry => entry.id === 'sse-cursor-resume')!
  const replace = (change: Partial<Entry>) => entries.map(entry => entry === first ? { ...entry, ...change } : entry)
  expect(() => loadVectors([...entries, first])).toThrow(/Duplicate/)
  expect(() => loadVectors(replace({ file: 'absent.json' }))).toThrow(/Missing/)
  expect(() => loadVectors(entries.filter(entry => entry !== first))).toThrow(/Undeclared/)
  expect(() => loadVectors(replace({ $schema: 'unknown.v1.json' }))).toThrow(/Unknown schema/)
  expect(() => loadVectors(replace({ $schema: 'rsi-release.v1.json' }))).toThrow(/mismatched schema/)
  expect(() => loadVectors(replace({ recordKinds: ['Task', 'TaskEvent', 'TaskEvent'] }))).toThrow(/violates/)
})

it('requires four distinct blind-test arms and aggregate-only sealed evidence', () => {
  const [comparison] = vectors.get('fair-budget-blind-comparison').records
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
  const { records, connections } = vectors.get('sse-cursor-resume')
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
  ['cli-envelope', 'cli-success-and-waiting', 0, { source: { mode: 'host' } }],
  ['cli-envelope', 'cli-success-and-waiting', 0, { diagnostics: [{ code: 400 }] }],
  ['cli-envelope', 'cli-success-and-waiting', 1, { exitCode: 0 }],
  ['cli-envelope', 'cli-conflict-and-idempotency', 0, { error: { code: 'IDEMPOTENCY_MISMATCH', retryable: 'yes' } }],
  ['cli-envelope', 'cli-conflict-and-idempotency', 1, { exitCode: 2 }],
  ['rsi-ontology', 'ontology-draft-diff', 1, { relative_uri: '../escape' }],
  ['rsi-ontology', 'ontology-draft-diff', 3, { base_revision: undefined }],
  ['rsi-task', 'task-lifecycle-events', 1, { fence: -1 }],
  ['rsi-task', 'task-lifecycle-events', 1, { status: 'done' }],
  ['rsi-task', 'task-lifecycle-events', 2, { seq: 0 }],
  ['rsi-task', 'task-lifecycle-events', 5, { deadline_at: 'tomorrow' }],
  ['rsi-eval', 'eval-four-states', 3, { verdict: 'skipped' }],
  ['rsi-eval', 'eval-four-states', 7, { min_coverage: 2 }],
  ['rsi-release', 'release-preview-approval', 0, { material_sha256: 'abc' }],
  ['rsi-release', 'writeback-journal-reconcile', 3, { state: 'UNKNOWN' }],
  ['rsi-release', 'writeback-journal-reconcile', 5, { expected_target_digest: undefined }],
] as const)('rejects invalid %s fields in vector %s record %i', (schema: SchemaName, vector, record, changes) => {
  const value = JSON.parse(JSON.stringify({ ...vectors.get(vector).records[record], ...changes }))
  expect(() => validateSchema(schema, value)).toThrow()
})
