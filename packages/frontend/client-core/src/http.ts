import { readText } from './body.js'
import type { HttpClient, HttpClientOptions } from './types.js'

export class HttpError extends Error {
  readonly status!: number
  readonly code?: string
  readonly details?: unknown
  readonly rawBody?: string
}

export function isCancellation(error: unknown, signal?: AbortSignal | null) {
  return signal?.aborted || (typeof error === 'object' && error !== null &&
    'name' in error && error.name === 'AbortError')
}

export function isPermanent(error: unknown) {
  return error instanceof HttpError && error.status >= 400 && error.status < 500 &&
    error.status !== 408 && error.status !== 429
}

export function httpError(message: string, status: number, fields?: Pick<HttpError, 'code' | 'details' | 'rawBody'>): HttpError {
  return Object.assign(new HttpError(message), { name: 'HttpError', status }, fields)
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

async function responseError(response: Response, signal?: AbortSignal | null): Promise<HttpError> {
  const fallback = `HTTP ${response.status}${response.statusText ? ' ' + response.statusText : ''}`
  let rawBody: string
  try {
    rawBody = await readText(response, signal)
  } catch (error) {
    if (isCancellation(error, signal)) throw error
    // Retain a known failure status even if its diagnostic body was truncated.
    return httpError(fallback, response.status)
  }
  let payload: unknown
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return httpError(fallback, response.status, { rawBody })
  }
  const root = record(payload)
  const problem = record(root?.error) ?? record(root?.detail) ?? root
  const description = problem?.message ?? root?.detail ?? root?.error ?? payload
  const message = typeof description === 'string' ? description : fallback
  return httpError(message, response.status, {
    code: typeof problem?.code === 'string' ? problem.code : undefined,
    details: problem?.details ?? root?.detail ?? payload,
  })
}

// Header providers and injected fetch implementations may settle after cancellation.
function abortable<T>(pending: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return pending
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

export async function request(
  options: HttpClientOptions | undefined, path: string, init: RequestInit, json = false,
): Promise<Response> {
  const { signal } = init
  signal?.throwIfAborted()
  const defaults = typeof options?.headers === 'function'
    ? await abortable(Promise.resolve(options.headers()), signal)
    : options?.headers
  const headers = new Headers(defaults)
  if (json && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  new Headers(init.headers).forEach((value, key) => headers.set(key, value))
  const url = options?.baseUrl ? new URL(path, options.baseUrl).href : path
  signal?.throwIfAborted()
  const fetcher = options?.fetch ?? globalThis.fetch
  const response = await abortable(fetcher(url, { ...init, headers }).then(response => {
    if (signal?.aborted) {
      void response.body?.cancel().catch(() => {})
      signal.throwIfAborted()
    }
    return response
  }), signal)
  if (!response.ok) throw await responseError(response, signal)
  return response
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  return {
    async json<T>(path: string, init: RequestInit = {}): Promise<T> {
      const response = await request(options, path, init, true)
      if (response.status === 204) return undefined as T
      const body = await readText(response, init.signal)
      return body.trim() ? JSON.parse(body) as T : undefined as T
    },
    async text(path, init = {}) {
      const response = await request(options, path, init)
      const body = await readText(response, init.signal)
      const media = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
      if (!body || !(media === 'application/json' || media?.endsWith('+json'))) return body
      const value: unknown = JSON.parse(body)
      if (typeof value === 'string') return value
      const content = record(value)?.content
      return typeof content === 'string' ? content : JSON.stringify(value, null, 2)
    },
  }
}
