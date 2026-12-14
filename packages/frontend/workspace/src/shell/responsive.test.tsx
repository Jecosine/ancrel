import { createRef } from 'react'
import { renderToString } from 'react-dom/server'
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceShell } from './index.js'
import { useReadingPosition } from './scroll.js'
import { ActivityRail } from '../rail/index.js'
import { animationFrames, observeSize } from '../../test/observe-size.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const config = { minWidth: 140, maxWidth: 320, defaultWidth: 220 }
const split = { leftConfig: config, rightConfig: config }
const rail = <ActivityRail aria-label="Pages" showLabels={false}
  items={[{ id: 'files', label: 'Files', icon: 'F' }]} />
const presets = ['workbench', 'studio', 'editorial'] as const

it.each(presets)('keeps the real center pane, its draft, scroll and saved widths in %s', preset => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  const write = vi.fn()
  const changed = vi.fn()
  const storage = { read: () => '200', write }
  render(<WorkspaceShell {...{ preset, rail, ref }} sidebar="Index" inspector="Properties"
    split={{ ...split, persistKey: 'prefs', storage }} onNarrowPaneChange={changed}
    inlineProperties={<span>Summary</span>} companionBar="Notes" statusBar="Ready">
    <h1>Document</h1><input aria-label="Draft" />
  </WorkspaceShell>)
  const shell = ref.current!
  const main = screen.getByRole('main')
  const draft = screen.getByRole('textbox') as HTMLInputElement
  draft.value = 'Uncommitted'
  main.scrollTop = 215
  function continuous() {
    expect(screen.getByRole('main')).toBe(main)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('textbox')).toBe(draft)
    expect(draft.value).toBe('Uncommitted')
    expect(main.scrollTop).toBe(215)
  }
  expect(shell.hasAttribute('data-measured')).toBe(false)
  expect(main.parentElement?.dataset.pane).toBe('center')
  resize(shell, 1440)
  expect(shell.hasAttribute('data-measured')).toBe(true)
  const count = preset === 'workbench' ? 2 : preset === 'studio' ? 1 : 0
  expect(screen.queryAllByRole('separator')).toHaveLength(count)
  resize(shell, 390)
  expect(shell.dataset.acTouch).toBe('auto')
  expect(screen.queryByRole('separator')).toBeNull()
  expect(screen.queryByRole('complementary')).toBeNull()
  const workbench = preset === 'workbench'
  const studio = preset === 'studio'
  const editorial = preset === 'editorial'
  expect(Boolean(screen.queryByText('Summary'))).toBe(!editorial)
  expect(Boolean(screen.queryByText('Notes'))).toBe(editorial)
  expect(Boolean(screen.queryByRole('navigation'))).toBe(workbench)
  if (workbench) {
    const nav = screen.getByRole('navigation')
    expect(nav.closest('.ac-WorkspaceShell-dock')).toBeTruthy()
    expect(nav.querySelectorAll('.ac-ActivityRail-name')).toHaveLength(1)
    expect(nav.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2)
  }
  continuous()
  const opener = screen.getByRole('button', { name: editorial ? 'Contents' : 'Show sidebar' })
  fireEvent.click(opener)
  const drawer = screen.getByRole('dialog')
  expect(drawer.dataset.side).toBe('left')
  expect(drawer.closest('.ac-Portal')?.getAttribute('data-ac-touch')).toBe('auto')
  expect(drawer.contains(document.activeElement)).toBe(true)
  expect(!!drawer.querySelector('nav')).toBe(studio)
  expect(main.closest('[inert]')).toBeTruthy()
  continuous()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(opener)
  const inspect = screen.getByRole('button', { name: editorial ? 'Details' : 'Show inspector' })
  fireEvent.click(inspect)
  const sheet = screen.getByRole('dialog')
  expect(sheet.dataset.detent).toBe(studio ? 'full' : 'half')
  expect(sheet.hasAttribute('aria-modal')).toBe(studio)
  expect(Boolean(main.closest('[inert]'))).toBe(studio)
  expect(document.body.style.overflow).toBe(studio ? 'hidden' : '')
  continuous()
  if (!studio) {
    fireEvent.pointerDown(draft)
    draft.focus()
    expect(screen.getByRole('dialog')).toBe(sheet)
  }
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(studio ? inspect : draft)
  expect(changed.mock.calls.flat()).toEqual(['sidebar', 'main', 'inspector', 'main'])
  fireEvent.click(opener)
  resize(shell, 1440)
  continuous()
  expect(shell.hasAttribute('data-ac-touch')).toBe(false)
  expect(document.querySelector('.ac-Backdrop,[inert],.ac-Portal')).toBeNull()
  expect(document.body.style.overflow).toBe('')
  expect(screen.queryAllByRole('separator').map(el => el.getAttribute('aria-valuenow'))).toEqual(Array(count).fill('200'))
  expect(write).not.toHaveBeenCalled()
})

it.each(['studio'] as const)('keeps rail-only navigation reachable and respects controlled swipe in %s', preset => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  const changed = vi.fn()
  const props = { ref, rail, preset, narrowBreakpoint: 900, onNarrowPaneChange: changed, children: 'Article' }
  const view = render(<WorkspaceShell {...props} narrowPane="main" />)
  const shell = ref.current!
  resize(shell, 850)
  const trigger = screen.getByRole('button')
  const swipe = (node: HTMLElement, x: number, end: number, y = 0) => {
    fireEvent.touchStart(node, { touches: [{ clientX: x, clientY: 0 }] })
    fireEvent.touchEnd(node, { changedTouches: [{ clientX: end, clientY: y }] })
  }
  swipe(shell, 4, 140)
  swipe(shell, 30, 150, 180)
  expect(changed).not.toHaveBeenCalled()
  swipe(shell, 30, 150)
  expect(changed).toHaveBeenCalledWith('sidebar')
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(trigger)
  view.rerender(<WorkspaceShell {...props} narrowPane="sidebar" />)
  const drawer = screen.getByRole('dialog')
  expect(within(drawer).getByRole('navigation')).toBeTruthy()
  swipe(drawer, 200, 20)
  expect(changed.mock.calls.flat()).toEqual(['sidebar', 'sidebar', 'main'])
  view.rerender(<WorkspaceShell {...props} narrowPane="sidebar" rail={undefined} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('main'))
})

it.each(presets)('keeps SSR and the no-observer fallback readable in %s', preset => {
  vi.stubGlobal('ResizeObserver', undefined)
  const tree = <main><WorkspaceShell mainAs="div" preset={preset} split={split}
    sidebar="Index" inspector="Notes" defaultNarrowPane="sidebar">Body</WorkspaceShell></main>
  const html = renderToString(tree)
  expect(html).toContain('Body')
  expect(html).not.toContain('data-measured')
  render(tree)
  expect(screen.getAllByRole('main')).toHaveLength(1)
  expect(screen.getByText('Body')).toBeTruthy()
  expect(Boolean(screen.queryByText('Notes'))).toBe(preset !== 'editorial')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('uses the same localized return action in the drawer and inspector', () => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} split={split} preset="editorial" sidebar="Topics" inspector="Notes"
    labels={{ showSidebar: 'Browse', showInspector: 'Inspect', backToMain: 'Back to page' }}>Body</WorkspaceShell>)
  resize(ref.current!, 390)
  for (const name of ['Browse', 'Inspect']) {
    const trigger = screen.getByRole('button', { name })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Back to page' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  }
})

it.each(presets)('accepts the first scroll during narrow hydration and overlapping resizes in %s', preset => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset={preset}>Article</WorkspaceShell>)
  const main = screen.getByRole('main')
  resize(ref.current!, 390)
  main.scrollTop = 160
  // The viewport changes before the first scroll event and the next paint.
  for (const width of [1280, 390, 1280]) {
    fireEvent(window, new Event('resize'))
    main.scrollTop = 0
    fireEvent.scroll(main)
    resize(ref.current!, width)
    expect(main.scrollTop).toBe(160)
  }
  fireEvent.wheel(main)
  main.scrollTop = 0
  fireEvent.scroll(main)
  frame()
  frame()
  expect(main.scrollTop).toBe(0)
})

it('keeps a new reading position that leaves the focused field offscreen during studio resize', () => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset="studio"><input /></WorkspaceShell>)
  const main = screen.getByRole('main')
  const field = screen.getByRole('textbox')
  main.getBoundingClientRect = () => new DOMRect(0, 0, 390, 180)
  field.getBoundingClientRect = () => new DOMRect(0, 700, 100, 20)
  resize(ref.current!, 348)
  field.focus()
  resize(ref.current!, 390)
  main.scrollTop = 160
  fireEvent(window, new Event('resize'))
  resize(ref.current!, 1280)
  frame()
  frame()
  expect(main.scrollTop).toBe(160)
})

it('retries an unreachable reading position when the pane regains its scroll range', () => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset="editorial">Article</WorkspaceShell>)
  const main = screen.getByRole('main')
  resize(ref.current!, 390)
  let top = 160
  let range = 500
  Object.defineProperties(main, {
    scrollTop: { get: () => top, set: (value: number) => { top = Math.min(value, range) } },
    clientHeight: { value: 800 },
    scrollHeight: { get: () => 800 + range },
  })
  fireEvent(window, new Event('resize'))
  resize(ref.current!, 1280)
  top = range = 0
  frame()
  frame()
  fireEvent.scroll(main)
  range = 40
  resize(main, 760)
  expect(top).toBe(40)
  range = 500
  resize(main, 800)
  expect(top).toBe(160)
})

it('waits for the committed width before releasing a viewport snapshot', () => {
  const frame = animationFrames()
  const root = createRef<HTMLDivElement>()
  const active = createRef<HTMLElement>()
  render(<div ref={root}><main ref={active}><input /></main></div>)
  const { result } = renderHook(() => useReadingPosition(root, active, 768))
  const main = active.current!
  screen.getByRole('textbox').focus()
  fireEvent.scroll(main)
  result.current.start(false)
  main.scrollTop = 60
  result.current.start(true)
  main.scrollTop = 424
  result.current.start(true)
  result.current.measure(390, 1280)
  frame()
  frame()
  frame()
  main.scrollTop = 0
  fireEvent.scroll(main)
  result.current.commit(390)
  expect(main.scrollTop).toBe(60)
  frame()
  main.scrollTop = 424
  frame()
  expect(main.scrollTop).toBe(60)
})

it('protects the last reading offset from focus reveal before and after measurement', () => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} narrowBreakpoint={920}><input defaultValue="e" /></WorkspaceShell>)
  const main = screen.getByRole('main')
  const draft = screen.getByRole('textbox')
  resize(ref.current!, 1280)
  draft.focus()
  // A reveal calculated for the old layout can overshoot after folding.
  main.getBoundingClientRect = () => new DOMRect(0, 0, 390, 184)
  draft.getBoundingClientRect = () => new DOMRect(0, -190, 100, 20)
  main.scrollTop = 186
  fireEvent.scroll(main)
  // The script's scroll event is still queued when the viewport changes.
  main.scrollTop = 60
  fireEvent(window, new Event('resize'))
  main.scrollTop = 424
  fireEvent.scroll(main)
  resize(ref.current!, 390)
  frame()
  main.scrollTop = 78
  fireEvent.scroll(main)
  frame()
  expect(main.scrollTop).toBe(60)
  expect(document.activeElement).toBe(draft)

  main.scrollTop = 105
  fireEvent.scroll(main)
  // A container-only resize can reveal the editor before the observer fires.
  main.scrollTop = 424
  resize(ref.current!, 1280)
  main.scrollTop = 0
  frame()
  frame()
  expect(main.scrollTop).toBe(105)
})

it('keeps restoring the article through focus changes and editing until a scroll key is pressed', () => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset="editorial"><input /></WorkspaceShell>)
  const main = screen.getByRole('main')
  const field = screen.getByRole('textbox')
  resize(ref.current!, 390)
  main.scrollTop = 160
  fireEvent.scroll(main)
  resize(ref.current!, 1280)
  field.focus()
  fireEvent.keyDown(field, { key: 'Home' })
  fireEvent.keyDown(field, { key: 'a' })
  main.scrollTop = 0
  frame()
  expect(main.scrollTop).toBe(160)
  expect(document.activeElement).toBe(field)
  field.blur()
  fireEvent.keyDown(main, { key: 'Home' })
  main.scrollTop = 0
  frame()
  expect(main.scrollTop).toBe(0)
})

it.each(['before', 'during'])('captures a scroll %s container measurement ahead of viewport resize', timing => {
  const frame = animationFrames()
  const root = createRef<HTMLDivElement>()
  const active = createRef<HTMLElement>()
  render(<div ref={root}><main ref={active} /></div>)
  const { result } = renderHook(() => useReadingPosition(root, active, 768))
  const main = active.current!
  if (timing === 'before') main.scrollTop = 160
  result.current.start(false)
  if (timing === 'during') {
    main.scrollTop = 160
    fireEvent.scroll(main)
  }
  main.scrollTop = 0
  fireEvent.scroll(main)
  result.current.start(true)
  result.current.measure(1280, 390)
  result.current.commit(1280)
  frame()
  frame()
  expect(main.scrollTop).toBe(160)
})

it('accepts a new positive reading offset after the original field loses focus', () => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset="workbench"><input /><button>Next</button></WorkspaceShell>)
  const main = screen.getByRole('main')
  screen.getByRole('textbox').focus()
  main.scrollTop = 360
  resize(ref.current!, 320)
  frame()
  main.scrollTop = 0
  frame()
  expect(main.scrollTop).toBe(360)
  resize(ref.current!, 1280)
  frame()
  screen.getByText('Next').focus()
  main.scrollTop = 200
  frame()
  expect(main.scrollTop).toBe(200)
})

it.each(presets)('restores unfocused reading offsets in both directions in %s', preset => {
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  render(<div data-testid="host"><WorkspaceShell ref={ref} preset={preset}>
    <section><div>Article</div></section>
  </WorkspaceShell></div>)
  const main = screen.getByRole('main')
  const article = screen.getByText('Article')
  const host = screen.getByTestId('host')
  for (const width of [390, 1280, 390]) {
    main.scrollTop = 300
    article.scrollTop = 90
    fireEvent.scroll(article)
    host.scrollTop = 45
    resize(ref.current!, width)
    frame()
    main.scrollTop = article.scrollTop = host.scrollTop = 0
    frame()
    expect([main.scrollTop, article.scrollTop, host.scrollTop]).toEqual([300, 90, 45])
  }
})
