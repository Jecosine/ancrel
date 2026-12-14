import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ChatComposer } from '../composer/index.js'
import { animationFrames, observeSize } from '../../test/observe-size.js'
import { WorkspaceShell } from './index.js'
import { resolveLayout } from './layout.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('groups editorial navigation and details below the article when a domain bar is supplied', () => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} preset="editorial" domainBar="Domains" sidebar="Tree" outline="Outline">
    Reading
  </WorkspaceShell>)
  resize(ref.current!, 390)
  const region = screen.getByRole('region', { name: 'Contents / Details' })
  expect(region.contains(screen.getByRole('button', { name: 'Contents' }))).toBe(true)
  expect(region.contains(screen.getByRole('button', { name: 'Details' }))).toBe(true)
})

it('scopes nested themes and densities and allows a single outer main', () => {
  render(<WorkspaceShell theme="dark" density="compact">
    <WorkspaceShell mainAs="div" theme="light" density="comfortable">Preview</WorkspaceShell>
  </WorkspaceShell>)
  const outer = screen.getByRole('main').closest('[data-ac=WorkspaceShell]')!
  const inner = screen.getByText('Preview').closest('[data-ac=WorkspaceShell]')!
  expect(outer.contains(inner)).toBe(true)
  expect([outer.getAttribute('data-theme'), outer.getAttribute('data-density')]).toEqual(['dark', 'compact'])
  expect([inner.getAttribute('data-theme'), inner.getAttribute('data-density')]).toEqual(['light', 'comfortable'])
  expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
  expect(document.documentElement.hasAttribute('data-density')).toBe(false)
})

const full = { wide: true, sidebar: true, inspector: true, rail: true, outline: true,
  inlineProperties: true, collapsed: false, requested: 'inspector' as const, persistKey: 'prefs' }

it.each(['workbench', 'studio', 'editorial'] as const)('resolves the desktop and mobile matrix for %s', preset => {
  const desktop = resolveLayout(preset, false, full)
  const mobile = resolveLayout(preset, true, { ...full, wide: false })
  expect(desktop).toMatchObject({
    left: preset !== 'studio', right: true, fixed: preset === 'editorial', pane: 'main',
    persistKey: preset === 'editorial' ? undefined : 'prefs:' + preset,
    rail: preset === 'editorial' ? undefined : 'side',
  })
  expect(mobile).toMatchObject({ left: false, right: false, pane: 'inspector', drawer: true,
    modal: preset === 'studio', companion: preset === 'editorial' })
  expect(resolveLayout(preset, true, { ...full, requested: 'sidebar' }).pane).toBe('sidebar')
  for (const narrow of [false, true]) {
    const empty = resolveLayout(preset, narrow, { ...full, sidebar: false, inspector: false, outline: false,
      inlineProperties: false, rail: false })
    expect(empty).toMatchObject({ left: false, right: false, drawer: false, sheet: false, pane: 'main' })
  }
})

it('resolves border boxes at 767/768/769 in a wide viewport and restores focus on slot removal', () => {
  const resize = observeSize()
  const changed = vi.fn()
  const ref = createRef<HTMLDivElement>()
  const mainRef = createRef<HTMLElement>()
  const props = { ref, mainRef, sidebar: 'Index', children: 'Editor', onNarrowPaneChange: changed }
  const view = render(<WorkspaceShell {...props} narrowPane="main" />)
  const main = mainRef.current
  for (const width of [769, 768, 767]) {
    resize(ref.current!, width)
    expect(screen.queryAllByRole('separator')).toHaveLength(width < 768 ? 0 : 1)
  }
  fireEvent.click(screen.getByRole('button', { name: 'Show sidebar' }))
  expect(changed).toHaveBeenCalledWith('sidebar')
  expect(screen.queryByRole('dialog')).toBeNull()
  view.rerender(<WorkspaceShell {...props} narrowPane="sidebar" />)
  expect(screen.getByRole('dialog').textContent).toContain('Index')
  view.rerender(<WorkspaceShell {...props} sidebar={undefined} narrowPane="sidebar" />)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(document.activeElement).toBe(main)
  expect(mainRef.current).toBe(main)
})

it('collapses the editorial outline without a separator or reserved space and moves it to the mobile sheet', () => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  const read = vi.fn()
  render(<WorkspaceShell ref={ref} preset="editorial" rail="Rail" domainBar="Domain" sidebar="Index"
    split={{ persistKey: 'prefs', storage: { read, write: vi.fn() } }}
    outline={<span>On this page</span>} inlineProperties={<span>Metadata</span>}>Article</WorkspaceShell>)
  for (const width of [1160, 1159, 1440, 390]) {
    resize(ref.current!, width)
    expect(!!screen.queryByText('On this page')).toBe(width >= 1160)
    expect(screen.queryAllByRole('separator')).toHaveLength(0)
    expect(screen.queryByText('Rail')).toBeNull()
    expect(screen.getByText('Domain')).toBeTruthy()
    expect(screen.queryAllByRole('complementary')).toHaveLength(width >= 1160 ? 2 : width >= 768 ? 1 : 0)
  }
  fireEvent.click(screen.getByText('Details'))
  const sheet = screen.getByRole('dialog')
  expect(sheet.contains(screen.getByText('Metadata'))).toBe(true)
  expect(sheet.contains(screen.getByText('On this page'))).toBe(true)
  expect(read).not.toHaveBeenCalled()
})

it('isolates persisted widths by preset and collapses the studio inspector', () => {
  const write = vi.fn()
  const split = { persistKey: 'review', storage: { read: () => null, write } }
  const view = render(<WorkspaceShell split={split} inspector="Tools">Draft</WorkspaceShell>)
  const main = screen.getByRole('main')
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' })
  view.rerender(<WorkspaceShell preset="studio" split={split} inspector="Tools">Draft</WorkspaceShell>)
  fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' })
  expect(write.mock.calls.map(([key]) => key)).toEqual(['review:workbench:right', 'review:studio:right'])
  fireEvent.click(screen.getByText('Hide inspector'))
  expect(screen.queryByRole('separator')).toBeNull()
  expect(screen.queryByText('Tools')).toBeNull()
  expect(view.container.querySelector<HTMLElement>('.ac-ResizableSplit')!.style.getPropertyValue('--ac-private-split-right')).toBe('0px')
  fireEvent.click(screen.getByText('Show inspector'))
  expect(screen.getByText('Tools')).toBeTruthy()
  expect(screen.getByRole('main')).toBe(main)
})

it('measures immediately without ResizeObserver and reads default pane once', () => {
  vi.stubGlobal('ResizeObserver', undefined)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 600))
  const view = render(<WorkspaceShell sidebar="Index" defaultNarrowPane="sidebar">Body</WorkspaceShell>)
  expect(screen.getByRole('dialog').textContent).toContain('Index')
  view.rerender(<WorkspaceShell sidebar="Index" defaultNarrowPane="main">Body</WorkspaceShell>)
  expect(screen.getByRole('dialog')).toBeTruthy()
})

it('coalesces repeated border-box observations into one frame, independent of viewport width', () => {
  const callbacks: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => callbacks.push(callback))
  let notify!: ResizeObserverCallback
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: ResizeObserverCallback) { notify = callback }
    observe() {}
    disconnect() {}
  })
  render(<WorkspaceShell preset="editorial" narrowBreakpoint={920} sidebar="Navigation">Body</WorkspaceShell>)
  for (const inlineSize of [919, 920, 919]) {
    notify([{ borderBoxSize: [{ inlineSize }], contentRect: { width: 1440 } }] as ResizeObserverEntry[], {} as ResizeObserver)
  }
  expect(callbacks).toHaveLength(1)
  expect(screen.queryByText('Contents')).toBeNull()
  act(() => callbacks.shift()!(0))
  expect(screen.getByText('Contents')).toBeTruthy()
})

it('shares a single visual viewport subscription for the composer, bottom sheet and dock', () => {
  const viewport = Object.assign(new EventTarget(), { height: 500, offsetTop: 50 })
  const add = vi.spyOn(viewport, 'addEventListener')
  const remove = vi.spyOn(viewport, 'removeEventListener')
  vi.stubGlobal('visualViewport', viewport)
  const frame = animationFrames()
  const resize = observeSize(frame)
  const ref = createRef<HTMLDivElement>()
  const view = render(<WorkspaceShell ref={ref} inspector="Details" statusBar={
    <ChatComposer label="Message" value="" onValueChange={String} onSend={String} />}>Editor</WorkspaceShell>)
  resize(ref.current!, 390)
  fireEvent.click(screen.getByText('Show inspector'))
  const sheet = screen.getByRole('dialog')
  expect(add.mock.calls.map(([name]) => name)).toEqual(['resize', 'scroll'])
  viewport.dispatchEvent(new Event('resize'))
  frame()
  expect(sheet.style.getPropertyValue('--ac-private-sheet-keyboard')).toBe('')
  frame()
  expect(sheet.style.getPropertyValue('--ac-private-sheet-keyboard')).toBe(window.innerHeight - 550 + 'px')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(remove).not.toHaveBeenCalled()
  view.unmount()
  expect(remove).toHaveBeenCalledTimes(2)
})
