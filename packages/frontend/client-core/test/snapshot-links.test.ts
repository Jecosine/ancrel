import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { projectPoint, unconfirmedEvidenceIds, unprojectPoint, validateSnapshotLinks } from '../src/snapshots/index.js'
import type {
  BBox, CheckReceipt, RegionAnnotationSnapshot, SnapshotEvidence, SnapshotRef,
} from '../src/snapshots/index.js'

const dir = new URL('../../../../schemas/golden-vectors/research-v1/', import.meta.url)
const bytes = (file: string) => readFileSync(new URL(file, dir))
const sha = (file: string) => createHash('sha256').update(bytes(file)).digest('hex')
const snapshot = (): RegionAnnotationSnapshot => JSON.parse(bytes('lines.json').toString())
const ref = (): SnapshotRef => JSON.parse(bytes('snapshot-ref.json').toString()).records[0]
function evidence(): SnapshotEvidence {
  return {
    ref: ref(), digest: sha('lines.json'),
    assets: ['a', 'b'].map(asset_id => ({
      asset_id, asset_version: 'r1', content_digest: sha(asset_id + '.pbm'), exif: 1, rawWidth: 8, rawHeight: 8,
    })),
  }
}

describe('region links', () => {
  it('binds the exact two PBMs and allows forward references and many-to-many sides', () => {
    const s = snapshot()
    expect(s).toEqual(JSON.parse(bytes('region-snapshot.json').toString()).records[0])
    validateSnapshotLinks(s, evidence())
    const [left, right, pair] = s.shapes
    if (pair.type !== 'pair-link') throw new Error()
    s.shapes.push({ ...left, id: 'l2' }, { ...right, id: 'r2' })
    pair.left.push('l2')
    pair.right.push('r2')
    s.shapes.reverse()
    validateSnapshotLinks(s)
  })

  it.each([
    ['duplicate asset', (s) => s.assets.push(s.assets[0])],
    ['duplicate shape', (s) => s.shapes.push(s.shapes[1])],
    ['duplicate assertion', (s) => { s.assertions[0].id = 'l' }],
    ['wrong version', (s) => { s.assets[0].asset_version = 'r2' }],
    ['missing region', (s) => s.shapes.shift()],
    ['invalid assertion', (s) => { s.assertions[0].target_id = 'detail' }],
    ['duplicate side', (s) => Object.assign(s.shapes[2], { left: ['l', 'l'] })],
    ['mixed side', (s) => Object.assign(s.shapes[2], { left: ['l', 'r'] })],
    ['same asset', (s) => Object.assign(s.shapes[2], { right: ['l'] })],
    ['dangling callout', (s) => Object.assign(s.shapes[3], { region_id: 'pair' })],
    ['anchor outside box', (s) => Object.assign(s.shapes[3], { anchor: { x: 0, y: 0 } })],
    ['clipped inset', (s) => Object.assign(s.shapes[4], { window: { x: 0, y: 0, w: 0.5, h: 0.5 } })],
    ['zero area', (s) => { (s.shapes[0] as BBox).rect.h = 0 }],
    ['decimal overflow', (s) => { (s.shapes[1] as BBox).rect = { x: 1e-17, y: 0, w: 1, h: 1 } }],
    ['unsupported shape', (s) => Object.assign(s.shapes[0], { type: 'ellipse' })],
  ] satisfies Array<[string, (s: RegionAnnotationSnapshot) => unknown]>)('rejects %s', (_, change) => {
    const s = snapshot()
    change(s)
    expect(() => validateSnapshotLinks(s)).toThrow(RangeError)
  })

  it('uses decimal sums at inclusive edges', () => {
    const s = snapshot()
    Object.assign(s.shapes[1], { rect: { x: 0.1, y: 0, w: 0.2, h: 1 } })
    Object.assign(s.shapes[3], { region_id: 'r', anchor: { x: 0.3, y: 1 } })
    validateSnapshotLinks(s)
    Object.assign(s.shapes[3], { anchor: { x: 0.30000000000000004, y: 1 } })
    expect(() => validateSnapshotLinks(s)).toThrow()
  })

  it.each([
    (e) => { e.digest = sha('region-snapshot.json') },
    (e) => { e.assets[0].content_digest = sha('b.pbm') },
    (e) => { e.assets[0].rawHeight = 7 },
    (e) => { e.ref.title = '不同标题' },
    (e) => { e.ref.inputs[0].pin.version = 'r2' },
    (e) => e.ref.inputs.pop(),
    (e) => e.ref.inputs.push(e.ref.inputs[0]),
  ] satisfies Array<(e: SnapshotEvidence) => unknown>)('rejects mismatched evidence %#', change => {
    const e = evidence()
    change(e)
    expect(() => validateSnapshotLinks(snapshot(), e)).toThrow()
  })

  const examples: Array<{ id: string, payload: RegionAnnotationSnapshot }> =
    JSON.parse(bytes('region-snapshot.json').toString()).extraValid
  it.each(examples)('validates the $id golden snapshot without promoting drafts', ({ id, payload }) => {
    expect(JSON.parse(bytes(id + '.json').toString())).toEqual(payload)
    validateSnapshotLinks(payload)
    expect(unconfirmedEvidenceIds(payload)).toEqual(id === 'model-draft' ? ['note'] : [])
    if (id === 'model-draft') {
      expect(payload.assertions[0]).toMatchObject({ author_kind: 'model', human_confirmed: false })
      expect(payload.shapes.slice(0, 2)).toMatchObject([{ visibility: 'visible' }, { visibility: 'partial' }])
    } else if (id === 'single-side') {
      expect(payload.shapes).toEqual([expect.objectContaining({ type: 'bbox', id: payload.assertions[0].target_id })])
      expect(payload.criteria_dict).toEqual({ id: 'line-properties', version: 'v2' })
      expect(payload.assertions[0].observation).toContain('只有左图')
    } else if (id === 'objective') {
      expect(payload.assertions[0]).not.toHaveProperty('stance')
    }
  })

  it('flags unconfirmed human and model records independently, excluding decorative shapes', () => {
    const s = snapshot()
    Object.assign(s.shapes[0], { human_confirmed: false })
    Object.assign(s.shapes[1], { author_kind: 'model', human_confirmed: true })
    Object.assign(s.shapes[2], { author_kind: 'model', human_confirmed: false })
    s.assertions[0].human_confirmed = false
    expect(unconfirmedEvidenceIds(s)).toEqual(['l', 'pair', 'note'])
  })

  it('allows either or both captions to be omitted and rejects conflicting captions', () => {
    const s = snapshot()
    const e = evidence()
    delete e.ref.caption
    validateSnapshotLinks(s, e)
    delete s.caption
    validateSnapshotLinks(s, e)
    validateSnapshotLinks(s, evidence())
    s.caption = '不同说明'
    expect(() => validateSnapshotLinks(s, evidence())).toThrow(/reference mismatch/)
  })

  it('requires an external dictionary only when an assertion sets a dimension key', () => {
    const s = snapshot()
    validateSnapshotLinks(s)
    s.assertions.push({ ...s.assertions[0], id: 'second', criteria_dimension_key: 'direction' })
    expect(() => validateSnapshotLinks(s)).toThrow(/criteria_dimension_key requires snapshot\.criteria_dict/)
    s.criteria_dict = { id: 'line-properties', version: 'v2' }
    validateSnapshotLinks(s)
  })

  // A transparent pixel center at (0.5, 0.5) in a raw 4 × 3 image. The host
  // decodes, mirrors and rotates once. Projecting must not reapply orientation.
  const orientations: {
    rawWidth: number, rawHeight: number, rawPoint: { x: number, y: number },
    cases: Array<{ exif: number, width_px: number, height_px: number, point: { x: number, y: number } }>,
  } = JSON.parse(bytes('exif-orientations.json').toString())
  it.each(orientations.cases)('checks dimensions and pixel center for EXIF $exif', item => {
    const { rawWidth, rawHeight, rawPoint } = orientations
    const { exif, width_px, height_px, point: { x, y } } = item
    const tx = exif >= 5 ? rawPoint.y : rawPoint.x
    const ty = exif >= 5 ? rawPoint.x : rawPoint.y
    expect(x).toBe([2, 3, 6, 7].includes(exif) ? width_px - tx : tx)
    expect(y).toBe([3, 4, 7, 8].includes(exif) ? height_px - ty : ty)
    const e = evidence()
    Object.assign(e.assets[0], { rawWidth, rawHeight, exif })
    const s = snapshot()
    Object.assign(s.assets[0], { width_px, height_px })
    validateSnapshotLinks(s, e)
    const options = { width_px, height_px, panel: { x: 0, y: 0, w: 10 * width_px, h: 10 * height_px } }
    const point = { x: x / width_px, y: y / height_px }
    const projected = projectPoint(point, options)
    expect(projected).toEqual({ x: 10 * x, y: 10 * y })
    expect(unprojectPoint(projected, options)).toEqual(point)
    Object.assign(s.assets[0], { width_px: height_px, height_px: width_px })
    expect(() => validateSnapshotLinks(s, e)).toThrow()
  })
})

describe('immutable pins and checks', () => {
  it('accepts duplicate edges, rejects cycles and conflicting content across kinds', () => {
    const table: SnapshotRef = JSON.parse(bytes('snapshot-ref.json').toString()).extraValid[0].payload
    expect(table.target.content_digest).toBe(sha('result.txt'))
    const region = ref()
    const edge = { edge: 'uses' as const, role: 'source', pin: table.target }
    region.inputs.push(edge, edge)
    validateSnapshotLinks([region, table])
    table.inputs.push({ ...edge, pin: region.target })
    expect(() => validateSnapshotLinks([region, table])).toThrow(/cycle/)
    expect(() => validateSnapshotLinks([{ ...table, inputs: [edge] }])).toThrow(/cycle/)
    table.inputs = []
    region.inputs.push({ ...edge, pin: { ...table.target, content_digest: sha('a.pbm') } })
    expect(() => validateSnapshotLinks([region, table])).toThrow(/Conflicting/)
  })

  const check: CheckReceipt = JSON.parse(bytes('check-receipt.json').toString()).records[0]
  const current = { ...check, notBefore: check.checked_at, now: '2026-12-24T01:00:00Z' }
  it('accepts a complete bound check at freeze time', () => validateSnapshotLinks(check, current))
  const invalidChecks: Partial<CheckReceipt>[] = [
    { checked_at: '2026-12-23T23:59:59Z' }, { checked_at: '2026-12-24T01:00:01Z' },
    { round_key: 'previous' }, { target: { ...check.target, version: 'r2' } }, { manifest_digest: sha('b.pbm') },
    { artifact_digests: { lines: sha('lines.json') } }, { artifact_digests: { ...check.artifact_digests, score: sha('a.pbm') } },
    { complete: false }, { status: 'fail' as const }, { status: 'unverified' as const },
  ]
  it.each(invalidChecks)('blocks stale, mismatched or incomplete checks %#', change => {
    expect(() => validateSnapshotLinks({ ...check, ...change }, current)).toThrow()
  })
})
