# @ancrel/client-core public API

## `.`

```json
{
  "types": "./dist/index.d.ts",
  "import": "./dist/index.js"
}
```

`types`

```ts
export declare function createHttpClient(options: HttpClientOptions): HttpClient;
export declare function decodeSse(body: ReadableStream<Uint8Array>, options?: {
    signal?: AbortSignal;
}): AsyncIterable<SseFrame>;
declare type HeadersInit = NonNullable<RequestInit['headers']>;
export declare interface HttpClient {
    json<T>(path: string, init?: RequestInit): Promise<T>;
    text(path: string, init?: RequestInit): Promise<string>;
}
export declare interface HttpClientOptions {
    baseUrl: string;
    fetch?: typeof globalThis.fetch;
    headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
}
export declare class HttpError extends Error {
    readonly status: number;
    readonly code?: string;
    readonly details?: unknown;
    readonly rawBody?: string;
}
export declare function postStream(url: string, body: unknown, options?: PostStreamOptions): AsyncIterable<SseFrame>;
export declare interface PostStreamOptions {
    client?: HttpClientOptions;
    signal?: AbortSignal;
    isDone?(f: SseFrame): boolean;
}
export declare interface SseFrame {
    event?: string;
    data: string;
    id?: string;
    retry?: number;
}
export declare function subscribe(options: SubscribeOptions): AsyncIterable<SseFrame>;
export declare interface SubscribeOptions {
    url: string;
    client?: HttpClientOptions;
    cursor?: string | null;
    backoff?: {
        initialMs?: number;
        factor?: number;
        maxMs?: number;
        jitter?: number;
    };
    maxRetries?: number;
    onError?(error: unknown, retrying: boolean): void;
    clock?(milliseconds: number, signal?: AbortSignal): Promise<void>;
    random?(): number;
    isTerminal?(frame: SseFrame): boolean;
    commitCursor?: 'on-id' | 'on-dispatch';
    onUnexpectedEof?: 'reconnect' | 'close' | 'error';
    signal?: AbortSignal;
}
export {};
```

## `./schemas/check-receipt.v1.json`

```json
"./dist/schemas/check-receipt.v1.json"
```

## `./schemas/region-snapshot.v1.json`

```json
"./dist/schemas/region-snapshot.v1.json"
```

## `./schemas/snapshot-ref.v1.json`

```json
"./dist/schemas/snapshot-ref.v1.json"
```

## `./schemas/snapshot-status.v1.json`

```json
"./dist/schemas/snapshot-status.v1.json"
```

## `./snapshots`

```json
{
  "types": "./dist/snapshots/index.d.ts",
  "import": "./dist/snapshots/index.js"
}
```

`types`

```ts
export declare interface Assertion extends Authorship {
    id: string;
    target_id: string;
    visibility: Visibility;
    observation: string;
    stance?: 'support' | 'refute';
    criteria_dimension_key?: string;
}
export declare interface Asset extends ImageSize {
    version_label: string;
    recorded_at?: string;
    title: string;
    caption?: string;
    asset_id: string;
    asset_version: string;
    content_digest: string;
    orientation: 'exif-normalized';
}
export declare interface Authorship {
    author_kind: 'human' | 'model';
    human_confirmed: boolean;
}
export declare interface BBox extends Authorship {
    visibility?: Visibility;
    type: 'bbox';
    id: string;
    asset_id: string;
    asset_version: string;
    rect: Rect;
}
export declare interface CheckReceipt {
    schemaVersion: 'ancrel.check-receipt.v1';
    target: Pin;
    purpose: string;
    stage: string;
    round_key: string;
    key: string;
    manifest_digest: string;
    artifact_digests: Record<string, string>;
    checked_at: string;
    status: 'pass' | 'fail' | 'unverified';
    complete: boolean;
    summary: string;
    location?: number;
    remedy?: string;
}
export declare interface Display {
    version_label: string;
    recorded_at: string;
    title: string;
    caption: string;
}
export declare interface ImageSize {
    width_px: number;
    height_px: number;
}
export declare interface PairLink extends Authorship {
    type: 'pair-link';
    id: string;
    left: string[];
    right: string[];
}
export declare interface PanelTransform extends ImageSize {
    crop?: Rect;
    panel: Rect;
    fit?: 'contain' | 'cover';
    zoom?: number;
    center?: Point;
    pan?: Point;
    matrix?: {
        a: number;
        b: number;
        c: number;
        d: number;
        e: number;
        f: number;
    };
    dpr?: number;
    inset?: {
        mainScale: number;
        zoom: number;
    };
}
export declare interface Pin {
    provider: string;
    scope_id: string;
    object_kind: string;
    object_id: string;
    version: string;
    content_digest: string;
}
export declare interface Point {
    x: number;
    y: number;
}
export declare function projectPoint(point: Point, options: PanelTransform): Point;
export declare interface ReceiptExpectation extends Pick<CheckReceipt, 'target' | 'purpose' | 'stage' | 'round_key' | 'key' | 'artifact_digests'> {
    notBefore: string;
    now: string;
}
export declare interface Rect extends Point {
    w: number;
    h: number;
}
export declare interface RegionAnnotationSnapshot extends Omit<Display, 'caption'> {
    caption?: string;
    criteria_dict?: {
        id: string;
        version: string;
    };
    schemaVersion: 'ancrel.region-snapshot.v1';
    provider: string;
    scope_id: string;
    snapshot_id: string;
    snapshot_version: string;
    assets: Asset[];
    shapes: Shape[];
    assertions: Assertion[];
}
export declare type Shape = BBox | PairLink | {
    type: 'callout';
    id: string;
    region_id: string;
    anchor: Point;
    label: string;
} | {
    type: 'inset-zoom';
    id: string;
    region_id: string;
    window: Rect;
    zoom: number;
};
export declare interface SnapshotEvidence {
    ref: SnapshotRef;
    digest: string;
    assets: Array<Pick<Asset, 'asset_id' | 'asset_version' | 'content_digest'> & {
        rawWidth: number;
        rawHeight: number;
        exif: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
    }>;
}
export declare interface SnapshotRef extends Display {
    schemaVersion: 'ancrel.snapshot-ref.v1';
    target: Pin;
    purpose: string;
    inputs: Array<{
        edge: 'derived-from' | 'uses' | 'renders';
        role: string;
        pin: Pin;
    }>;
}
export declare type SnapshotStatus = {
    schemaVersion: 'ancrel.snapshot-status.v1';
    provider: string;
    scope_id: string;
    snapshot_id: string;
    latest_version: string | null;
    recorded_at: string;
    version_label: string;
} & ({
    status: 'valid';
    invalid_reason?: string;
} | {
    status: 'invalidated' | 'pending-replacement';
    invalid_reason: string;
});
export declare function unconfirmedEvidenceIds(snapshot: RegionAnnotationSnapshot): string[];
export declare function unprojectPoint(point: Point, options: PanelTransform): Point;
export declare function validateSnapshotLinks(snapshot: RegionAnnotationSnapshot, evidence?: SnapshotEvidence): void;
export declare function validateSnapshotLinks(refs: SnapshotRef[]): void;
export declare function validateSnapshotLinks(record: CheckReceipt, expected: ReceiptExpectation): void;
export declare type Visibility = 'visible' | 'partial' | 'not-visible' | 'unknown';
export {};
```
