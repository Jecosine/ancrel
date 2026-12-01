import type { HttpClient, HttpClientOptions, PostStreamOptions, SseFrame, SubscribeOptions } from './types.js'

export type * from './types.js'

export class HttpError extends Error {
  readonly status!: number
  readonly code?: string
  readonly details?: unknown
  readonly rawBody?: string
}

export function createHttpClient(options: HttpClientOptions): HttpClient
export function createHttpClient(): never {
  throw new Error('HTTP client is pending implementation')
}

export function decodeSse(body: ReadableStream<Uint8Array>, options?: { signal?: AbortSignal }): AsyncIterable<SseFrame>
export function decodeSse(): never {
  throw new Error('SSE decoding is pending implementation')
}

export function subscribe(options: SubscribeOptions): AsyncIterable<SseFrame>
export function subscribe(): never {
  throw new Error('SSE subscription is pending implementation')
}

export function postStream(url: string, body: unknown, options?: PostStreamOptions): AsyncIterable<SseFrame>
export function postStream(): never {
  throw new Error('POST streaming is pending implementation')
}
