import { createRef } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DomainBar, MetadataStrip, PageOutline, UnifiedDiffBlock } from './index.js'
import { ShowcaseStage, ShowcaseGallery, ShowcaseMatrix } from './showcase/index.js'
import { animationFrames, observeSize } from '../test/observe-size.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  history.replaceState({}, '', '/')
})

it('provides router link props, an active page, action items and detached search', () => {
  const select = vi.fn()
  render(<DomainBar brand="Product" meta="Version" search={<input />} actions={<button>Tools</button>}
    activeId="guide" renderItemLink={props => <a data-router="custom" {...props} />}
    items={[{ id: 'guide', href: '/guide', label: 'Guide' }, { id: 'open', label: 'Open', onSelect: select }]} />)
  const link = screen.getByRole('link')
  expect(link.getAttribute('aria-current')).toBe('page')
  expect(link.getAttribute('data-router')).toBe('custom')
  fireEvent.click(screen.getByText('Open'))
  expect(select).toHaveBeenCalledWith('open', expect.anything())
  expect(screen.getByRole('navigation').contains(screen.getByRole('textbox'))).toBe(false)
})

const items = [{ id: 'one', title: 'First' }, { id: 'two', title: 'Second', level: 3 as const }]

it('handles SSR, a local scroll root, hashes, a short last section and replacement headings without observers', () => {
  const frame = animationFrames()
  vi.stubGlobal('IntersectionObserver', undefined)
  const root = createRef<HTMLDivElement>()
  const outline = (headings = items) => <>
    <div ref={root}>{headings.map(item => <h2 key={item.id} id={item.id}>{item.id}</h2>)}</div>
    <PageOutline scrollRoot={root} items={headings} offset={20} />
  </>
  expect(renderToString(<PageOutline items={items.slice(0, 1)} />)).toBe('')
  expect(renderToString(outline())).toContain('On this page')
  history.replaceState({}, '', '#one')
  const view = render(outline())
  const active = () => view.container.querySelector('[aria-current]')?.textContent
  expect(active()).toBe('First')
  Object.defineProperties(root.current!, { scrollHeight: { value: 300 }, clientHeight: { value: 200 } })
  vi.spyOn(screen.getByText('two'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 100, 20))
  history.replaceState({}, '', '#two')
  fireEvent(window, new Event('hashchange'))
  expect(active()).toBe('Second')
  fireEvent.scroll(root.current!)
  frame()
  expect(active()).toBe('First')
  root.current!.scrollTop = 100
  fireEvent.scroll(root.current!)
  frame()
  expect(active()).toBe('Second')
  view.rerender(outline([{ id: 'new', title: 'New' }, { id: 'last', title: 'Last' }]))
  expect(active()).toBe('Last')
})

it('reveals the controlled link inside the outline and supports selection overrides', () => {
  const onSelectItem = vi.fn((_item, event) => event.preventDefault())
  const view = render(<PageOutline items={items} activeId="one" onSelectItem={onSelectItem} />)
  const nav = screen.getByRole('navigation')
  vi.spyOn(nav, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 80))
  vi.spyOn(screen.getByText('Second'), 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 90, 100, 20))
  view.rerender(<PageOutline items={items} activeId="two" onSelectItem={onSelectItem} />)
  expect(nav.scrollTop).toBe(30)
  fireEvent.click(screen.getByText('First'))
  expect(onSelectItem).toHaveBeenCalledWith(items[0], expect.anything())
  expect(screen.getByText('Second').getAttribute('aria-current')).toBe('location')
})

it('presents linked metadata and copies the full import source from a focusable preview', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const snippet = "import { Thing } from 'example'"
  render(<MetadataStrip items={[{ id: 'name', label: 'Name', value: 'Example', tone: 'info', href: '/info' }]}
    variant="inspector" links={[{ id: 'docs', label: 'Read', href: '/docs' }]} importSnippet={snippet} />)
  fireEvent.click(screen.getByText(snippet))
  expect(document.activeElement).toBe(screen.getByText(snippet))
  expect(screen.getAllByRole('link')).toHaveLength(2)
  await act(async () => { fireEvent.click(screen.getByText('Copy')) })
  expect(writeText).toHaveBeenCalledWith(snippet)
})

it('keeps the specimen mounted, scopes mobile preferences and supports controlled source switches', () => {
  const storage = { getItem: () => '{"theme":"light","density":"compact"}', setItem: vi.fn() }
  const onViewChange = vi.fn()
  const props = { code: 'raw', storageKey: 'demo', storage, showThemeControl: true, showDensityControl: true,
    onViewChange, children: <input aria-label="Specimen" /> }
  const view = render(<ShowcaseStage {...props} view="preview" />)
  const specimen = screen.getByRole('textbox')
  expect(specimen.closest('[data-theme]')?.getAttribute('data-theme')).toBe('light')
  fireEvent.click(screen.getByLabelText('Code'))
  expect(onViewChange).toHaveBeenCalledWith('code')
  expect((screen.getByLabelText('Preview') as HTMLInputElement).checked).toBe(true)
  view.rerender(<ShowcaseStage {...props} view="code" />)
  expect((screen.getByLabelText('Code') as HTMLInputElement).checked).toBe(true)
  expect(screen.getByTitle('Mobile (390px)').contains(screen.getByLabelText('Mobile'))).toBe(true)
  fireEvent.click(screen.getByLabelText('Mobile'))
  expect(specimen.closest('[data-density]')?.getAttribute('data-density')).toBe('touch')
  fireEvent.click(screen.getByText('Theme'))
  expect(storage.setItem).toHaveBeenLastCalledWith('demo', expect.stringContaining('"theme":"dark"'))
  expect(screen.getByRole('textbox')).toBe(specimen)
  expect(screen.getByText('raw')).toBeTruthy()
})

it('omits the source switch for preview-only galleries', () => {
  render(<ShowcaseStage>Live specimens</ShowcaseStage>)
  expect(screen.queryByRole('radiogroup', { name: 'View' })).toBeNull()
  expect(screen.getByRole('radiogroup', { name: 'Viewport' })).toBeTruthy()
})

it('renders both views on the server and updates uncontrolled radio state', () => {
  const tree = <ShowcaseGallery><ShowcaseMatrix>
    <ShowcaseStage code="source">Example</ShowcaseStage>
  </ShowcaseMatrix></ShowcaseGallery>
  expect(renderToString(tree)).toMatch(/Example.*source/)
  render(tree)
  fireEvent.click(screen.getByLabelText('Code'))
  expect((screen.getByLabelText('Code') as HTMLInputElement).checked).toBe(true)
})

it('supports explicit file groups and switches to plain text on the same pre', () => {
  const resize = observeSize()
  const files = [{ path: 'a', kind: 'modified' as const, diff: '-old\n+new' }]
  const view = render(<UnifiedDiffBlock diff="text" files={files} />)
  const pre = screen.getByRole('region')
  expect(screen.getByRole('button').textContent).toContain('a+1 / -1')
  view.rerender(<UnifiedDiffBlock diff="text" plain files={files} />)
  expect(pre.textContent).toBe('text')
  view.rerender(<UnifiedDiffBlock diff={"--- a/a\n+++ b/a\n+new"} narrowMode="files" narrowBreakpoint={920} />)
  resize(pre, 920)
  expect(screen.queryByRole('button')).toBeNull()
  resize(pre, 919)
  expect(screen.getByRole('button')).toBeTruthy()
})
