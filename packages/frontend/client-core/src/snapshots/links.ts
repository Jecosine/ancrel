import { checkWindow, contains } from './bounds.js'
import type {
  BBox, CheckReceipt, Pin, ReceiptExpectation, RegionAnnotationSnapshot, SnapshotEvidence, SnapshotRef,
} from './types.js'

function requireLink(valid: unknown, reason: string): asserts valid {
  if (!valid) throw new RangeError(reason)
}

function pinKey(pin: Pin): string {
  return JSON.stringify([pin.provider, pin.scope_id, pin.object_kind, pin.object_id, pin.version])
}

// Check an already selected set of direct-input lists. Identical edges are idempotent.
function references(refs: SnapshotRef[]): void {
  const digests = new Map<string, string>()
  const edges = new Map<string, Set<string>>()
  function register(pin: Pin) {
    const key = pinKey(pin)
    requireLink(!digests.has(key) || digests.get(key) === pin.content_digest, 'Conflicting pin')
    digests.set(key, pin.content_digest)
    return key
  }
  for (const ref of refs) {
    const key = register(ref.target)
    requireLink(!edges.has(key), 'Duplicate target')
    edges.set(key, new Set(ref.inputs.map(input => register(input.pin))))
  }
  const visiting = new Set<string>()
  function visit(key: string) {
    const inputs = edges.get(key)
    if (!inputs) return
    requireLink(!visiting.has(key), 'Dependency cycle')
    visiting.add(key)
    inputs.forEach(visit)
    visiting.delete(key)
    edges.delete(key)
  }
  edges.forEach((_, key) => visit(key))
}

function checkEvidence(snapshot: RegionAnnotationSnapshot, evidence: SnapshotEvidence): void {
  const { ref, digest, assets } = evidence
  const { target } = ref
  requireLink(target.provider === snapshot.provider && target.scope_id === snapshot.scope_id
    && target.object_kind === 'region-snapshot' && target.object_id === snapshot.snapshot_id
    && target.version === snapshot.snapshot_version && target.content_digest === digest
    && ref.recorded_at === snapshot.recorded_at && ref.version_label === snapshot.version_label
    && ref.title === snapshot.title
    && (snapshot.caption === undefined || ref.caption === undefined || ref.caption === snapshot.caption),
    'Snapshot reference mismatch')

  references([ref])
  const pins = ref.inputs.map(input => input.pin).filter(pin => pin.object_kind === 'asset')
  const inputs = new Map(pins.map(pin => [pin.object_id, pin]))
  const observed = new Map(assets.map(asset => [asset.asset_id, asset]))
  requireLink(pins.length === snapshot.assets.length && assets.length === snapshot.assets.length,
    'Incomplete or duplicate assets')
  for (const asset of snapshot.assets) {
    const pin = inputs.get(asset.asset_id)
    const raw = observed.get(asset.asset_id)
    requireLink(pin && raw && pin.provider === snapshot.provider && pin.scope_id === snapshot.scope_id
      && pin.version === asset.asset_version && raw.asset_version === asset.asset_version
      && pin.content_digest === asset.content_digest && raw.content_digest === asset.content_digest,
    'Asset reference mismatch')
    requireLink(Number.isInteger(raw.exif) && raw.exif >= 1 && raw.exif <= 8
      && asset.width_px === (raw.exif >= 5 ? raw.rawHeight : raw.rawWidth)
      && asset.height_px === (raw.exif >= 5 ? raw.rawWidth : raw.rawHeight), 'Asset dimensions mismatch')
  }
}

function regions(snapshot: RegionAnnotationSnapshot, evidence?: SnapshotEvidence): void {
  const assets = new Map(snapshot.assets.map(asset => [asset.asset_id, asset.asset_version]))
  requireLink(assets.size === snapshot.assets.length, 'Duplicate asset')
  const ids = new Set<string>()
  const boxes = new Map<string, BBox>()
  const targets = new Set<string>()
  for (const shape of snapshot.shapes) {
    requireLink(!ids.has(shape.id), 'Duplicate shape')
    ids.add(shape.id)
    if (shape.type === 'bbox') {
      checkWindow(shape.rect)
      requireLink(assets.get(shape.asset_id) === shape.asset_version, 'Unknown asset version')
      boxes.set(shape.id, shape)
      targets.add(shape.id)
    }
  }
  function box(id: string) {
    const value = boxes.get(id)
    requireLink(value, 'Unknown region')
    return value
  }
  function side(keys: string[]) {
    const sources = new Set(keys.map(id => box(id).asset_id))
    requireLink(sources.size === 1 && new Set(keys).size === keys.length, 'Invalid pair side')
    return sources.values().next().value
  }
  for (const shape of snapshot.shapes) {
    switch (shape.type) {
      case 'bbox': break
      case 'pair-link':
        requireLink(side(shape.left) !== side(shape.right), 'Same asset on both sides')
        targets.add(shape.id)
        break
      case 'callout':
        requireLink(contains(box(shape.region_id).rect, shape.anchor), 'Anchor outside region')
        break
      case 'inset-zoom':
        checkWindow(shape.window)
        requireLink(Number.isFinite(shape.zoom) && shape.zoom > 1
          && contains(shape.window, box(shape.region_id).rect), 'Invalid inset')
        break
      default: throw new RangeError('Unsupported shape')
    }
  }
  for (const assertion of snapshot.assertions) {
    requireLink(!ids.has(assertion.id), 'Duplicate assertion')
    ids.add(assertion.id)
    requireLink(targets.has(assertion.target_id), 'Invalid assertion target')
    requireLink(assertion.criteria_dimension_key === undefined || snapshot.criteria_dict,
      'Assertion.criteria_dimension_key requires snapshot.criteria_dict')
  }
  if (evidence) checkEvidence(snapshot, evidence)
}

function receipt(record: CheckReceipt, expected: ReceiptExpectation): void {
  requireLink(expected && pinKey(record.target) === pinKey(expected.target)
    && record.target.content_digest === expected.target.content_digest
    && record.manifest_digest === expected.target.content_digest
    && record.stage === expected.stage && record.purpose === expected.purpose
    && record.round_key === expected.round_key && record.key === expected.key, 'Wrong receipt binding')
  const artifacts = Object.entries(expected.artifact_digests)
  requireLink(artifacts.length > 0 && artifacts.length === Object.keys(record.artifact_digests).length
    && artifacts.every(([key, value]) => record.artifact_digests[key] === value), 'Artifact coverage mismatch')
  requireLink(record.checked_at >= expected.notBefore && record.checked_at <= expected.now, 'Stale or future receipt')
  requireLink(record.status === 'pass' && record.complete, 'Check did not pass')
}

/**
 * Return IDs for the consumer's submission gate without rejecting valid drafts.
 * Confirmation is independent of the author kind.
 */
export function unconfirmedEvidenceIds(snapshot: RegionAnnotationSnapshot): string[] {
  const ids: string[] = []
  for (const shape of snapshot.shapes) {
    if ((shape.type === 'bbox' || shape.type === 'pair-link') && shape.human_confirmed !== true) ids.push(shape.id)
  }
  for (const assertion of snapshot.assertions) {
    if (assertion.human_confirmed !== true) ids.push(assertion.id)
  }
  return ids
}

/** After schema validation, throw RangeError on the first inconsistent link. */
export function validateSnapshotLinks(snapshot: RegionAnnotationSnapshot, evidence?: SnapshotEvidence): void
export function validateSnapshotLinks(refs: SnapshotRef[]): void
export function validateSnapshotLinks(record: CheckReceipt, expected: ReceiptExpectation): void
export function validateSnapshotLinks(
  ...args: [RegionAnnotationSnapshot, SnapshotEvidence?] | [SnapshotRef[]] | [CheckReceipt, ReceiptExpectation]
): void {
  const [value, context] = args
  if (Array.isArray(value)) return references(value)
  if (value.schemaVersion === 'ancrel.check-receipt.v1') {
    requireLink(context && 'now' in context, 'Missing receipt expectation')
    return receipt(value, context)
  }
  requireLink(value.schemaVersion === 'ancrel.region-snapshot.v1'
    && (!context || 'ref' in context), 'Unexpected snapshot or evidence')
  regions(value, context)
}
