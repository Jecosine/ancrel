import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHttpClient } from '@ancrel/client-core'
import { projectPoint, unconfirmedEvidenceIds, unprojectPoint, validateSnapshotLinks } from '@ancrel/client-core/snapshots'
import type { CheckReceipt, RegionAnnotationSnapshot, SnapshotRef, SnapshotStatus } from '@ancrel/client-core/snapshots'
import status from '@ancrel/client-core/schemas/snapshot-status.v1.json' with { type: 'json' }
import region from '@ancrel/client-core/schemas/region-snapshot.v1.json' with { type: 'json' }
import ref from '@ancrel/client-core/schemas/snapshot-ref.v1.json' with { type: 'json' }
import receipt from '@ancrel/client-core/schemas/check-receipt.v1.json' with { type: 'json' }
import { Ajv2020 } from 'ajv/dist/2020.js'
import { createRequire } from 'node:module'

assert.equal(typeof createHttpClient, 'function')
const ajv = new Ajv2020({ strict: true })
createRequire(import.meta.url)('ajv-formats')(ajv)
for (const schema of [region, ref, receipt, status]) {
  const path = 'schemas/' + schema.$id
  const installed = new URL(import.meta.resolve('@ancrel/client-core/' + path))
  assert.deepEqual(readFileSync(installed), readFileSync(path))
  ajv.addSchema(schema)
}

function sample<T>(schema: { $id: string }): T {
  const validate = ajv.compile<T>({ $ref: schema.$id })
  const vectors = JSON.parse(readFileSync(schema.$id.replace('.v1.json', '.json'), 'utf8'))
  for (const item of vectors.negative) assert.equal(validate(item.payload), false)
  for (const item of vectors.extraValid) assert(validate(item.payload))
  const first: unknown = vectors.records[0]
  assert(validate(first))
  return first
}

const snapshot = sample<RegionAnnotationSnapshot>(region)
validateSnapshotLinks(snapshot)
assert.deepEqual(unconfirmedEvidenceIds(snapshot), [])
const draft: RegionAnnotationSnapshot = {
  ...snapshot,
  assertions: [{ ...snapshot.assertions[0], author_kind: 'model', human_confirmed: false }],
}
validateSnapshotLinks(draft)
assert.deepEqual(unconfirmedEvidenceIds(draft), ['note'])
const pending = sample<SnapshotStatus>(status)
assert.equal(pending.status, 'pending-replacement')
assert.equal(pending.latest_version, null)
assert.ok(pending.invalid_reason.trim())
const reference = sample<SnapshotRef>(ref)
delete reference.caption
validateSnapshotLinks([reference])
const keyed = { ...snapshot, assertions: [{ ...snapshot.assertions[0], criteria_dimension_key: 'direction' }] }
assert(ajv.validate(region.$id, keyed))
assert.throws(() => validateSnapshotLinks(keyed), /criteria_dict/)
validateSnapshotLinks({ ...keyed, criteria_dict: { id: 'line-properties', version: 'v2' } })
assert.equal(sample<CheckReceipt>(receipt).status, 'pass')
const view = { ...snapshot.assets[0], panel: { x: 0, y: 0, w: 80, h: 80 } }
const point = { x: 0.3125, y: 0.5 }
assert.deepEqual(unprojectPoint(projectPoint(point, view), view), point)
console.log(process.version, 'ESM, schema bytes, offline vectors and projection passed')
