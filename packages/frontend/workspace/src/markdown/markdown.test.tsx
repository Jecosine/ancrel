import { createHash } from 'node:crypto'
import { createRef } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { sanitizeHref, SimpleMarkdown } from './index.js'

afterEach(cleanup)

it.each(['https://example.com/a', 'HTTP://example.com', 'mailto:name@example.com', '#part', '?q=one',
  '/guide', './guide', '../guide', 'guide/chapter', 'guide/a:b', 'notes from today'])('allows %s', href => {
  expect(sanitizeHref(href)).toBe(href)
})
it.each(['', ' ', 'javascript:void(0)', 'JaVaScRiPt:foo', 'data:text/plain,x', 'vbscript:x', 'file:///x',
  'ftp://example.com', '//other.test', '/\\other.test', 'java\tscript:x', 'java\nscript:x', 'jav\u0000ascript:x',
  'java script:x', '<DaTa:text/html,hi>', 'https:', 'https://', 'https://a\u007fb'])('rejects %j', href => {
  expect(sanitizeHref(href)).toBeNull()
})

it('only creates anchors for allowed destinations, retains labels, and renders HTML as text', () => {
  const source = ['[**one**](javascript:void(1)) [two](data:text/html,hi) [three](vBsCrIpT:hi)',
    '[four](java\tscript:hi) <img src=x onerror=example()>',
    '[local](../chapter_(1) "Chapter") [web](<https://example.com>) https://example.org.',
    '[mail](mailto:a@example.com) [section](#here)'].join('\n')
  const { container } = render(<SimpleMarkdown source={source} />)
  const links = screen.getAllByRole('link')
  expect(links.map(a => a.getAttribute('href'))).toEqual(['../chapter_(1)', 'https://example.com',
    'https://example.org', 'mailto:a@example.com', '#here'])
  expect(links[0].title).toBe('Chapter')
  expect(links[0].getAttribute('target')).toBeNull()
  expect(links[1].getAttribute('rel')).toContain('noopener')
  expect(container.querySelector('img')).toBeNull()
  expect(container.querySelector('strong')?.textContent).toBe('one')
  expect(container.textContent).toContain('<img src=x onerror=example()>')
})

it('supports literal delimiters, nested emphasis, exact-length code spans and bare links', () => {
  const source = '**bold *within*** and ___both___ ~~gone~~ snake_case_here \\*literal\\* `` a`b `` [https://example.org](#local)'
  const { container } = render(<SimpleMarkdown source={source} />)
  expect(container.querySelector('strong em')?.textContent).toBe('within')
  expect(container.querySelectorAll('strong em')[1]?.textContent).toBe('both')
  expect(container.querySelector('del')?.textContent).toBe('gone')
  expect(container.textContent).toContain('snake_case_here *literal*')
  expect(container.querySelector('code')?.textContent).toBe('a`b')
  expect(screen.getAllByRole('link')).toHaveLength(1)
})

it('renders real heading levels, nested quotes and mixed task lists with loose continuations', () => {
  const input = ['# One', '### Three ###', '###### Six', '> > Quoted', '', '3. First', '   continuation',
    '   - [x] Checked', '', '   - [ ] Open', '4. Last', '', '---', 'End'].join('\n')
  const { container } = render(<SimpleMarkdown source={input} />)
  expect(screen.getAllByRole('heading').map(h => h.tagName)).toEqual(['H1', 'H3', 'H6'])
  expect(container.querySelector('blockquote blockquote')?.textContent).toBe('Quoted')
  expect(container.querySelector('ol')?.start).toBe(3)
  expect(container.querySelector('ol > li > ul')?.children.length).toBe(2)
  expect((screen.getByRole('checkbox', { name: 'Checked' }) as HTMLInputElement).checked).toBe(true)
  expect((screen.getByRole('checkbox', { name: 'Open' }) as HTMLInputElement).checked).toBe(false)
  expect(screen.getByRole('separator')).toBeTruthy()
})

it('aligns table columns, preserves escaped and code-span pipes and normalizes row widths', () => {
  const lines = ['| Item | Value |', '| :---: | ---: |', '| a\\|b | `x|y` |',
    '| ``x`\\|y`` | slash\\\\| extra |', '| only |']
  const { rerender } = render(<SimpleMarkdown source={lines.join('\n')} />)
  expect(screen.getAllByRole('columnheader').map(h => h.dataset.align)).toEqual(['center', 'right'])
  expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['a|b', 'x|y', 'x`|y', 'slash\\', 'only', ''])
  rerender(<SimpleMarkdown source={'a\\|b\n---|---'} />)
  expect(screen.queryByRole('table')).toBeNull()
})

it.each([false, true])('preserves unclosed fences and ignores shorter or differently marked closers, streaming=%s', streaming => {
  const code = 'x\n~~~\n```'
  const { container, rerender } = render(<SimpleMarkdown streaming={streaming} source={'````js\n' + code} />)
  expect(container.querySelector('pre code')?.textContent).toBe(code)
  expect(container.querySelector('code')?.dataset.language).toBe('js')
  rerender(<SimpleMarkdown streaming={streaming} source={'````js\n' + code + '\n`````\n# End'} />)
  expect(screen.getByRole('heading').textContent).toBe('End')
})

it('accepts padded tilde fences, keeps multiline indentation and preserves an unmarked table cell starting with a dash', () => {
  const { container } = render(<SimpleMarkdown source={'~~~   \n    sample\n~~~\nA | B\n--- | ---\n- first | value'} />)
  expect(container.querySelector('pre code')?.textContent).toBe('    sample')
  expect(screen.getByRole('cell', { name: '- first' })).toBeTruthy()
})

it('keeps unfinished trailing tables readable until a boundary or the final render', () => {
  const text = 'A | B\n--- | ---\nleft | right'
  const { rerender, container } = render(<SimpleMarkdown source={text} streaming />)
  for (const ending of ['', '\n']) {
    rerender(<SimpleMarkdown source={text + ending} streaming />)
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.textContent).toBe(text)
  }
  for (const ending of ['\n\n', '\n# Next', '\nFollowing block']) {
    rerender(<SimpleMarkdown source={text + ending} streaming />)
    expect(within(screen.getByRole('table')).getAllByRole('cell')).toHaveLength(2)
  }
  rerender(<SimpleMarkdown source={text} streaming={false} />)
  expect(screen.getByRole('table')).toBeTruthy()
})

it('strips only complete leading frontmatter on request, preserves CRLF text and forwards the ref', () => {
  const ref = createRef<HTMLDivElement>()
  const text = '---\r\ntitle: Notes\r\n---\r\n# Body'
  const { rerender } = render(<SimpleMarkdown source={text} ref={ref} className="ac-Markdown-sm" />)
  expect(ref.current?.textContent).toContain('title: Notes')
  expect(ref.current?.classList.contains('ac-Markdown-sm')).toBe(true)
  rerender(<SimpleMarkdown source={text} frontmatter="strip" ref={ref} />)
  expect(ref.current?.textContent).toBe('Body')
  rerender(<SimpleMarkdown source={'---\nvisible'} frontmatter="strip" ref={ref} />)
  expect(ref.current?.textContent).toBe('visible')
  rerender(<SimpleMarkdown source={'\n '} ref={ref} />)
  expect(ref.current).toBeNull()
})

it('snapshots the rendered structure and text of a long document', () => {
  const sections = Array.from({ length: 120 }, (_, i) => [
    '## Chapter ' + (i + 1), '', '> **Observation** from row ' + i, '',
    '| Column | Code |', '| --- | --- |', '| ' + i + ' | `a|b` |', '',
    '- [x] Review', '  - Detail ' + i,
  ].join('\n'))
  const html = renderToStaticMarkup(<SimpleMarkdown source={sections.join('\n\n')} />)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const top = doc.body.firstElementChild!
  const counts = Object.fromEntries(['h2', 'blockquote', 'table', 'ul', 'input', 'code'].map(tag => [tag, top.querySelectorAll(tag).length]))
  expect({
    counts,
    first: top.firstElementChild?.outerHTML,
    last: top.lastElementChild?.outerHTML,
    completeMarkupSha256: createHash('sha256').update(html).digest('hex'),
  }).toMatchSnapshot()
})
