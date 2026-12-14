import { createRef } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { computeClientFileDiffs, computeUnifiedDiffText, UnifiedDiffBlock } from './index.js'

import { observeSize } from '../../test/observe-size.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const server = [
  'diff --git a/notes b/notes', '--- a/notes', '+++ b/notes', '@@ -10,2 +20,2 @@ section',
  ' same', '--- removed text', '+++ added text', '\\ No newline at end of file',
  '--- a/next', '+++ b/next', '@@ -0,0 +1 @@', '+created',
]

it('keeps literal signs and source text legible without CSS and numbers both sides of each hunk', () => {
  const ref = createRef<HTMLPreElement>()
  const { getByRole, container } = render(<UnifiedDiffBlock diff={server.join('\r\n') + '\r\n'}
    label="Review" className="layout" ref={ref} />)
  expect(ref.current).toBe(getByRole('region', { name: 'Review' }))
  expect(ref.current?.classList.contains('layout')).toBe(true)
  expect(ref.current?.textContent).toBe(server.join('\n'))
  const rows = [...container.querySelectorAll('.ac-Diff-row')]
  expect(rows.map(r => r.getAttribute('data-kind'))).toEqual([
    'meta', 'file', 'file', 'hunk', 'context', 'remove', 'add', 'meta', 'file', 'file', 'hunk', 'add',
  ])
  expect(rows.map(row => [...row.querySelectorAll('[aria-hidden]')].map(el => el.getAttribute('data-line'))).slice(4, 7))
    .toEqual([['10', '20'], ['11', null], [null, '21']])
  expect(rows.at(-1)?.querySelector('[data-line]')?.getAttribute('data-line')).toBe('1')
})

it('renders more than a thousand server lines, handles empty input and standalone fragments', () => {
  const lines = Array.from({ length: 1200 }, (_, i) => '+Item ' + i)
  const { container, rerender } = render(<UnifiedDiffBlock diff={['@@ -0,0 +1,1200 @@', ...lines].join('\n')} />)
  expect(container.querySelectorAll('[data-kind="add"]')).toHaveLength(1200)
  expect(container.querySelector('[data-line="1200"]')?.nextElementSibling?.textContent).toBe('+Item 1199')
  rerender(<UnifiedDiffBlock diff={''} />)
  expect(container.querySelectorAll('.ac-Diff-row')).toHaveLength(0)
  rerender(<UnifiedDiffBlock diff={'+added\n-removed\n text'} />)
  expect(container.querySelectorAll('[data-line]')).toHaveLength(0)
})

it('merges adjacent context windows and splits distant edits into separately numbered hunks', () => {
  const before = Array.from({ length: 18 }, (_, i) => 'Line ' + i)
  const after = [...before]
  after.splice(2, 1, 'two')
  after.splice(4, 1, 'four')
  after.splice(16, 1, 'sixteen')
  const preview = computeUnifiedDiffText(before.join('\n') + '\n', after.join('\n') + '\n', 'notes')
  expect(preview.match(/^@@.*$/gm)).toEqual(['@@ -1,7 +1,7 @@', '@@ -15,4 +15,4 @@'])
  expect(preview).toContain(' Line 1\n-Line 2\n+two\n Line 3\n-Line 4\n+four')
  expect(preview).not.toContain('Line 10')
})

it('handles empty sides, trailing newlines and bounded alignment', () => {
  expect(computeUnifiedDiffText('same', 'same')).toBe('')
  expect(computeUnifiedDiffText('', 'line\n')).toBe('--- a/file\n+++ b/file\n@@ -0,0 +1,1 @@\n+line')
  expect(computeUnifiedDiffText('line\n', '')).toContain('@@ -1,1 +0,0 @@\n-line')
  expect(computeUnifiedDiffText('line', 'line\n')).toContain('-line\n\\ No newline at end of file\n+line')
  const near = '1\n2\n3\n4\n'
  expect(computeUnifiedDiffText('anchor\n', near + 'anchor\n')).not.toContain('-anchor')
  expect(computeUnifiedDiffText('anchor\n', near + '5\nanchor\n')).toContain('-anchor')
})

it('sorts changed own keys and distinguishes new or deleted empty files from unchanged files', () => {
  const before = { z: 'before\n', gone: '', same: 'keep' }
  const after = { z: 'after\n', empty: '', same: 'keep', constructor: 'ctor', ['__proto__']: 'text' }
  const result = computeClientFileDiffs(before, after)
  expect(result.map(({ path, kind }) => [path, kind])).toEqual([
    ['__proto__', 'added'], ['constructor', 'added'], ['empty', 'added'], ['gone', 'deleted'], ['z', 'modified'],
  ])
  expect(result[2].diff).toBe('--- /dev/null\n+++ b/empty')
  expect(result[3].diff).toBe('--- a/gone\n+++ /dev/null')
  expect(result.at(-1)?.diff).toBe(computeUnifiedDiffText(before.z, after.z, 'z'))
  expect(computeClientFileDiffs(before, before)).toEqual([])
})

it('groups only paired file headers outside hunks, with local controls and a stable pre', () => {
  const resize = observeSize()
  const ref = createRef<HTMLPreElement>()
  const view = render(<UnifiedDiffBlock ref={ref} narrowMode="files" diff={server.join('\n')} />)
  const region = view.getByRole('region')
  resize(region, 768)
  expect(view.queryByRole('button')).toBeNull()
  resize(region, 375)
  expect(view.getByRole('region')).toBe(ref.current)
  expect(region.tagName).toBe('PRE')
  expect(region.querySelector('div,details')).toBeNull()
  const [first, next] = view.getAllByRole('button')
  expect(view.getAllByRole('button')).toHaveLength(2)
  expect(first.textContent).toBe('notes+1 / -1')
  expect(next.textContent).toBe('next+1 / -0')
  const removed = region.querySelector('[data-kind="remove"]')!
  expect(removed.textContent).toBe('--- removed text\n')
  expect(removed.querySelectorAll('.ac-Diff-gutter')).toHaveLength(1)
  expect(removed.querySelector('[data-line="11"]')).toBeTruthy()
  expect(region.querySelector('[data-kind="add"]')?.textContent).toBe('+++ added text\n')
  fireEvent.click(first)
  expect(first.getAttribute('aria-expanded')).toBe('false')
  expect(document.getElementById(first.getAttribute('aria-controls')!)?.hidden).toBe(true)
  expect(next.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(first)
  expect(first.getAttribute('aria-expanded')).toBe('true')
  view.rerender(<UnifiedDiffBlock ref={ref} narrowMode="files" diff={'+added\n-removed'} />)
  expect(view.queryByRole('button')).toBeNull()
  expect(region.textContent).toBe('+added\n-removed')
})

it('renders 1,200 changes across files and keeps the second file independent', () => {
  const resize = observeSize()
  const lines = Array.from({ length: 600 }, (_, i) => '+Item ' + i)
  const diff = ['one', 'two'].flatMap(name => ['--- a/' + name, '+++ b/' + name, '@@ -0,0 +1,600 @@', ...lines])
  const view = render(<UnifiedDiffBlock narrowMode="files" diff={diff.join('\n')} />)
  const region = view.getByRole('region')
  resize(region, 320)
  expect(region.querySelectorAll('[data-kind="add"]')).toHaveLength(1200)
  expect(region.querySelectorAll('[data-line="600"]')).toHaveLength(2)
  expect(view.getAllByRole('button').map(b => b.textContent)).toEqual(['one+600 / -0', 'two+600 / -0'])
})
