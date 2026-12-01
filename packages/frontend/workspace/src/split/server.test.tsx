// @vitest-environment node
import { renderToString } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { ResizableSplit } from './index.js'

it('[preserve-6] server-renders with no window, observer or storage access', () => {
  expect(typeof window).toBe('undefined')
  const storage = { read: vi.fn(), write: vi.fn() }
  const html = renderToString(
    <ResizableSplit left="Outline" leftConfig={{ defaultWidth: 220, minWidth: 180, maxWidth: 340 }}
      persistKey="server" storage={storage}>Article</ResizableSplit>,
  )
  expect(html).toContain('--ac-private-split-left:220px')
  expect(html).toContain('aria-valuenow="220"')
  expect(storage.read).not.toHaveBeenCalled()
  expect(storage.write).not.toHaveBeenCalled()
})
