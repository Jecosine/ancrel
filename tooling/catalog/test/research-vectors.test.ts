import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateSchema } from '../src/schemas.js'
import type { SchemaName } from '../src/schemas.js'
import { root } from './data.js'

const vectorDir = join(root, 'schemas/golden-vectors/research-v1')
const conformanceDir = join(vectorDir, 'conformance')

const researchSchemas = [
  'exploration',
  'composition-lock',
  'ref-bundle',
  'memory-rule',
  'snapshot-ref',
  'snapshot-status',
  'check-receipt',
  'region-snapshot',
] as const satisfies readonly SchemaName[]

interface NegativeCase {
  recordKind: string
  reason: string
  payload: unknown
}

interface ExtraValidCase {
  recordKind: string
  payload: unknown
}

interface DigestVector {
  value: string
  sha256: string
}

interface VectorFile {
  schema: string
  recordKinds: string[]
  records: unknown[]
  extraValid: ExtraValidCase[]
  negative: NegativeCase[]
  digestVectors?: DigestVector[]
}

interface ConformanceFile {
  schema_version: string
  suite: string
  fixtures: Array<{
    id: string
    name: string
    expected: Record<string, unknown>
    invariants: string[]
  }>
}

function canonicalSha256(value: unknown): string {
  const serialized = JSON.stringify(value)
  return createHash('sha256').update(serialized, 'utf8').digest('hex')
}

describe('research-v1 golden vectors', () => {
  it('validates all 25 record types across the 8 schemas at both root and named $defs', () => {
    let totalKinds = 0
    for (const name of researchSchemas) {
      const data: VectorFile = JSON.parse(readFileSync(join(vectorDir, `${name}.json`), 'utf8'))
      expect(data.schema).toBe(`${name}.v1.json`)
      expect(data.records.length).toBe(data.recordKinds.length)
      for (const [index, record] of data.records.entries()) {
        const kind = data.recordKinds[index]!
        validateSchema(name, record, `${name}.json[${index}]`)
        validateSchema(name, record, `${name}.json[${index}]:${kind}`, kind)
        totalKinds += 1
      }
      for (const [index, item] of data.extraValid.entries()) {
        validateSchema(name, item.payload, `${name}.json:extra[${index}]`)
        validateSchema(name, item.payload, `${name}.json:extra[${index}]:${item.recordKind}`, item.recordKind)
      }
    }
    expect(totalKinds).toBe(25)
  })

  it.each(researchSchemas)('rejects all negative cases for %s', (name) => {
    const data: VectorFile = JSON.parse(readFileSync(join(vectorDir, `${name}.json`), 'utf8'))
    expect(data.negative.length).toBeGreaterThan(0)
    for (const item of data.negative) {
      expect(() => validateSchema(name, item.payload, `${name}:${item.recordKind}:${item.reason}`)).toThrow()
      expect(() => validateSchema(name, item.payload, `${name}:${item.recordKind}:${item.reason}`, item.recordKind)).toThrow()
    }
  })

  it.each(['bbox', 'pair-link', 'assertion'])('requires explicit origin and confirmation on %s', type => {
    const snapshot = JSON.parse(readFileSync(join(vectorDir, 'lines.json'), 'utf8'))
    const record = type === 'assertion' ? snapshot.assertions[0]
      : snapshot.shapes.find((shape: { type: string }) => shape.type === type)
    for (const [field, invalid] of [['author_kind', 'person'], ['human_confirmed', 'false']]) {
      const value = record[field]
      delete record[field]
      expect(() => validateSchema('region-snapshot', snapshot)).toThrow()
      record[field] = invalid
      expect(() => validateSchema('region-snapshot', snapshot)).toThrow()
      record[field] = value
    }
  })

  it('keeps observations, dictionary metadata and calendar values strictly typed', () => {
    const snapshot = JSON.parse(readFileSync(join(vectorDir, 'lines.json'), 'utf8'))
    const reject = (patch: object) => expect(() => validateSchema('region-snapshot', { ...snapshot, ...patch })).toThrow()
    reject({ shapes: [] })
    reject({ caption: '' })
    reject({ recorded_at: '2026-12-24' })
    reject({ criteria_dict: { id: 'lines' } })
    reject({ criteria_dict: { id: 'lines', version: 'v1', extra: true } })
    reject({ shapes: [{ ...snapshot.shapes[0], visibility: 'hidden' }] })
    for (const stance of ['neutral', null]) reject({ assertions: [{ ...snapshot.assertions[0], stance }] })
    for (const recorded_at of ['2025-02-29', '2026-01-01T00:00:00+09:00', '', null]) {
      reject({ assets: [{ ...snapshot.assets[0], recorded_at }] })
    }
  })

  it('verifies canonical non-ASCII SHA-256 digest vectors (no ASCII escaping)', () => {
    const data: VectorFile = JSON.parse(readFileSync(join(vectorDir, 'ref-bundle.json'), 'utf8'))
    expect(data.digestVectors).toBeDefined()
    for (const vec of data.digestVectors!) {
      expect(canonicalSha256(vec.value)).toBe(vec.sha256)
    }
  })

  it('loads all 18 A4 conformance fixtures with unique IDs and expected outcomes', () => {
    const files = [
      ['budget-and-pause.json', 6],
      ['eval-and-claims.json', 8],
      ['ref-bundle-and-memory.json', 4],
    ] as const
    const seen = new Set<string>()
    for (const [file, expectedCount] of files) {
      const parsed: ConformanceFile = JSON.parse(readFileSync(join(conformanceDir, file), 'utf8'))
      expect(parsed.schema_version).toBe('ancrel.fixtures.v1')
      expect(parsed.fixtures).toHaveLength(expectedCount)
      for (const fixture of parsed.fixtures) {
        expect(seen.has(fixture.id)).toBe(false)
        seen.add(fixture.id)
        expect(fixture.expected).toBeDefined()
        expect(fixture.invariants.length).toBeGreaterThan(0)
      }
    }
    expect(seen.size).toBe(18)
  })
})
