export async function* readUtf8(body: ReadableStream<Uint8Array>, signal?: AbortSignal | null) {
  const reader = body.getReader()
  const decoder = new TextDecoder('utf-8')
  let released = false
  function release() {
    if (released) return
    released = true
    // A caller can abort while the generator is paused at a yield. Unlock immediately,
    // even if the source is still finishing its asynchronous cancellation.
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  signal?.addEventListener('abort', release, { once: true })
  try {
    while (!signal?.aborted) {
      const { value, done } = await reader.read()
      if (signal?.aborted) return
      const text = done ? decoder.decode() : decoder.decode(value, { stream: true })
      if (text) yield text
      if (done) return
    }
  } catch (error) {
    if (!signal?.aborted) throw error
  } finally {
    signal?.removeEventListener('abort', release)
    release()
  }
}

export async function readText(response: Response, signal?: AbortSignal | null): Promise<string> {
  const chunks: string[] = []
  if (response.body) {
    for await (const text of readUtf8(response.body, signal)) chunks.push(text)
  }
  signal?.throwIfAborted()
  return chunks.join('')
}
