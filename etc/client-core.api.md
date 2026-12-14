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
