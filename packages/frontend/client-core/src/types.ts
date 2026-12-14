// Node's Fetch types expose the header initializer through RequestInit.
type HeadersInit = NonNullable<RequestInit['headers']>

export interface HttpClientOptions {
  baseUrl: string
  fetch?: typeof globalThis.fetch
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)
}

export interface HttpClient {
  json<T>(path: string, init?: RequestInit): Promise<T>
  text(path: string, init?: RequestInit): Promise<string>
}

export interface SseFrame {
  event?: string
  data: string
  id?: string
  retry?: number
}

export interface SubscribeOptions {
  url: string
  client?: HttpClientOptions
  cursor?: string | null
  backoff?: { initialMs?: number; factor?: number; maxMs?: number; jitter?: number }
  /** Consecutive retries before surfacing the error. Defaults to unlimited. */
  maxRetries?: number
  onError?(error: unknown, retrying: boolean): void
  /** Injectable, abort-aware backoff sleep. */
  clock?(milliseconds: number, signal?: AbortSignal): Promise<void>
  random?(): number
  isTerminal?(frame: SseFrame): boolean
  commitCursor?: 'on-id' | 'on-dispatch'
  onUnexpectedEof?: 'reconnect' | 'close' | 'error'
  signal?: AbortSignal
}

export interface PostStreamOptions {
  client?: HttpClientOptions
  signal?: AbortSignal
  isDone?(f: SseFrame): boolean
}
