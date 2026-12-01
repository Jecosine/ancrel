// @vitest-environment node
import { expect, it, vi } from 'vitest'
import readUpdates from './App.js'

it('keeps the snapshot and appends messages up to the completion frame', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ cursor: '6', messages: ['Before'] }))
    .mockResolvedValueOnce(new Response(
      'id: 7\nevent: message\ndata: After\n\nevent: done\ndata: complete\n\nevent: message\ndata: Ignored\n\n',
    ))
  expect(await readUpdates({ baseUrl: 'https://example.test/api/', fetch })).toEqual(['Before', 'After'])
  const [url, init] = fetch.mock.calls[1]
  expect(url).toBe('https://example.test/api/updates?after=6')
  expect(new Headers(init?.headers).get('Last-Event-ID')).toBe('6')
  expect(fetch).toHaveBeenCalledTimes(2)
})
