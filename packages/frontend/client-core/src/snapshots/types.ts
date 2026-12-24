export interface Display {
  version_label: string
  recorded_at: string
  title: string
  caption: string
}

export interface Pin {
  provider: string
  scope_id: string
  object_kind: string
  object_id: string
  version: string
  content_digest: string
}

export interface SnapshotRef extends Display {
  schemaVersion: 'ancrel.snapshot-ref.v1'
  target: Pin
  purpose: string
  inputs: Array<{ edge: 'derived-from' | 'uses' | 'renders', role: string, pin: Pin }>
}

export type SnapshotStatus = {
  schemaVersion: 'ancrel.snapshot-status.v1'
  provider: string
  scope_id: string
  snapshot_id: string
  latest_version: string | null
  recorded_at: string
  version_label: string
} & (
  | { status: 'valid', invalid_reason?: string }
  | { status: 'invalidated' | 'pending-replacement', invalid_reason: string }
)

export interface CheckReceipt {
  schemaVersion: 'ancrel.check-receipt.v1'
  target: Pin
  purpose: string
  stage: string
  round_key: string
  key: string
  manifest_digest: string
  artifact_digests: Record<string, string>
  checked_at: string
  status: 'pass' | 'fail' | 'unverified'
  complete: boolean
  summary: string
  location?: number
  remedy?: string
}

export interface Point { x: number, y: number }
export interface Rect extends Point { w: number, h: number }
export interface ImageSize { width_px: number, height_px: number }

export interface Asset extends ImageSize {
  version_label: string
  /** Date-only values retain their calendar date. UTC timestamps display in local time. */
  recorded_at?: string
  title: string
  caption?: string
  asset_id: string
  asset_version: string
  content_digest: string
  orientation: 'exif-normalized'
}

export type Visibility = 'visible' | 'partial' | 'not-visible' | 'unknown'

export interface Authorship {
  author_kind: 'human' | 'model'
  human_confirmed: boolean
}

export interface BBox extends Authorship {
  visibility?: Visibility
  type: 'bbox'
  id: string
  asset_id: string
  asset_version: string
  rect: Rect
}

/** Exporter-defined ordered slots without implied semantics. */
export interface PairLink extends Authorship {
  type: 'pair-link'
  id: string
  left: string[]
  right: string[]
}

export type Shape = BBox | PairLink
  | { type: 'callout', id: string, region_id: string, anchor: Point, label: string }
  | { type: 'inset-zoom', id: string, region_id: string, window: Rect, zoom: number }

export interface Assertion extends Authorship {
  id: string
  target_id: string
  visibility: Visibility
  observation: string
  /** Refers to a consumer-bound proposition. Omit for objective observations. */
  stance?: 'support' | 'refute'
  criteria_dimension_key?: string
}

export interface RegionAnnotationSnapshot extends Omit<Display, 'caption'> {
  caption?: string
  criteria_dict?: { id: string, version: string }
  schemaVersion: 'ancrel.region-snapshot.v1'
  provider: string
  scope_id: string
  snapshot_id: string
  snapshot_version: string
  assets: Asset[]
  shapes: Shape[]
  assertions: Assertion[]
}

/** Independent evidence. Hash original bytes before decoding or parsing. */
export interface SnapshotEvidence {
  ref: SnapshotRef
  digest: string
  assets: Array<Pick<Asset, 'asset_id' | 'asset_version' | 'content_digest'> & {
    rawWidth: number
    rawHeight: number
    exif: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  }>
}

/** The caller supplies the current freeze, per-check freshness limit and clock. */
export interface ReceiptExpectation extends Pick<CheckReceipt,
  'target' | 'purpose' | 'stage' | 'round_key' | 'key' | 'artifact_digests'> {
  notBefore: string
  now: string
}
