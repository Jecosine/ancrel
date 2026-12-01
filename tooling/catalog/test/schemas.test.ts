import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compileSchemas, validateSchema, schemaNames } from '../src/schemas.js'
import { fixture, root, status, wire } from './data.js'

const validateItem = (data: unknown) => validateSchema('registry-item', data)
const extracted = { mode: 'extracted', origin: 'example', path: 'src/queue.go',
  rights: 'org-internal; approved-by=owner; ref=item-15', changes: 'Adapted the public names.' }
const commit = '4'.repeat(40)
const indexEntry = { id: wire.id, kind: wire.kind, layer: wire.layer, language: wire.language,
  package: wire.package.name, version: wire.package.version, stability: wire.stability, summary: wire.summary,
  href: 'registry/fe.status-badge.json', sha256: 'a'.repeat(64) }
const index = { schemaVersion: 1, release: '0.1.0', baseUrl: 'https://example.org/v/0.1.0/', items: [indexEntry] }
const schema = (name: string) => JSON.parse(readFileSync(join(root, 'schemas', name + '.v1.json'), 'utf8'))
describe('offline schema bundle', () => {
  it('compiles the five Draft 2020-12 resources and validates a snapshot', () => {
    const validate = compileSchemas()
    expect(schemaNames).toHaveLength(5)
    for (const name of schemaNames) expect(schema(name).$schema).toBe('https://json-schema.org/draft/2020-12/schema')
    validate('registry-index', index)
    validate('registry-item', wire)
    validate('catalog-descriptor', status)
    validate('dtcg-profile', { sys: { size: { $type: 'dimension', $value: '{ref.size}' } } })
    validate('backend-export', JSON.parse(readFileSync(join(root, fixture, 'ancrel.export.json'), 'utf8')))
  })
  it('shares all item/index enum definitions', () => {
    for (const key of ['kind', 'layer', 'language']) {
      const item = schema('registry-item').properties[key].enum
      expect(item.length).toBeGreaterThan(1)
      expect(schema('registry-index').properties.items.items.properties[key]).toEqual({
        $ref: 'registry-item.v1.json#/properties/' + key,
      })
      for (const value of item) validateSchema('registry-index', { ...index, items: [{ ...indexEntry, [key]: value }] })
      expect(() => validateSchema('registry-index', { ...index, items: [{ ...indexEntry, [key]: 'unknown' }] })).toThrow()
    }
  })
  it.each([
    ['layer', { id: 'be.status-badge' }, /pattern/],
    ['missing commit', { provenance: extracted }, /required property 'commit'/],
    ['short commit', { provenance: { ...extracted, commit: 'beef' } }, /40/],
    ['stable', { stability: 'stable' }, /required property 'compatibility'/],
    ['deprecated', { stability: 'deprecated' }, /required property 'deprecation'/],
  ] as const)('rejects %s', (_name, change, error) => expect(() => validateItem({ ...wire, ...change })).toThrow(error))
  it('checks provenance format and optional references', () => {
    validateItem({ ...wire, provenance: { ...extracted, commit } })
    validateItem({ ...wire, provenance: { ...wire.provenance, references: [{ repo: 'example', commit, path: 'src/key.ts', note: 'Behavior' }] } })
    expect(() => validateItem({ ...wire, provenance: { ...extracted, commit, rights: 'approved' } })).toThrow(/rights/)
  })
  it('rejects unknown fields, bad hashes and unlisted entries in a published index', () => {
    for (const entry of [{ ...indexEntry, sha256: 'g'.repeat(64) }, { ...indexEntry, unlisted: true }, { ...indexEntry, extra: 1 }]) {
      expect(() => validateSchema('registry-index', { ...index, items: [entry] })).toThrow()
    }
  })
  it('rejects computed descriptor fields at each nesting level', () => {
    for (const change of [{ props: [] }, { tokenDependencies: [] }, { sha256: '' }, { package: wire.package },
      { api: wire.api }, { examples: wire.examples }, { schemaVersion: 1 }]) {
      expect(() => validateSchema('catalog-descriptor', { ...status, ...change })).toThrow(/additional properties/)
    }
  })
})

describe('DTCG profile', () => {
  const token = ($type: string, $value: unknown) => ({ ref: { sample: { $type, $value } } })
  const color = { colorSpace: 'srgb', components: [0.5, 0, 1], alpha: 1 }
  const length = { value: 2, unit: 'px' }
  const shadow = { color, offsetX: length, offsetY: length, spread: length, blur: length }
  it.each([
    ['color', color], ['dimension', length], ['duration', { value: 0.2, unit: 's' }],
    ['fontFamily', ['Inter', 'sans-serif']], ['fontWeight', 500], ['number', 0],
    ['shadow', [shadow]], ['cubicBezier', [0.2, -1, 0, 1]],
  ])('supports literal and alias values of %s', (type, value) => {
    for (const input of [value, '{ref.size2}', '{sys.type.heading.1.size}']) {
      validateSchema('dtcg-profile', token(type as string, input))
    }
  })
  it.each([
    ['dimension', { value: 2, unit: 'em' }], ['duration', { value: 1, unit: 'px' }],
    ['color', { ...color, alpha: 1.5 }], ['shadow', { ...shadow, blur: 7 }],
    ['fontFamily', '{comp.family}'], ['fontWeight', 1001], ['number', '{missing}'], ['cubicBezier', [2, 1, 0, 1]],
  ])('rejects malformed %s', (type, value) => expect(() => validateSchema('dtcg-profile', token(type as string, value))).toThrow())
})
