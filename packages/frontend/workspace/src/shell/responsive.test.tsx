import { createRef } from 'react'
import { renderToString } from 'react-dom/server'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceShell } from './index.js'
import { ActivityRail } from '../rail/index.js'
import { observeSize } from '../../test/observe-size.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const config = { minWidth: 140, maxWidth: 320, defaultWidth: 220 }
const split = { leftConfig: config, rightConfig: config }
const rail = <ActivityRail aria-label="Pages" showLabels={false}
  items={[{ id: 'files', label: 'Files', icon: 'F' }]} />
const presets = ['workbench', 'studio', 'editorial'] as const

it.each(presets)('keeps the real center pane, its draft, scroll and saved widths in %s', narrowLayout => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  const write = vi.fn()
  const changed = vi.fn()
  const storage = { read: () => '200', write }
  render(<WorkspaceShell {...{ narrowLayout, rail, ref }} sidebar="Index" inspector="Properties"
    split={{ ...split, persistKey: 'prefs', storage }} onNarrowPaneChange={changed}
    inlineProperties={<span>Summary</span>} companionBar="Notes" statusBar="Ready">
    <input aria-label="Draft" />
  </WorkspaceShell>)
  const shell = ref.current!
  const main = screen.getByRole('main')
  const draft = screen.getByRole('textbox') as HTMLInputElement
  draft.value = 'Uncommitted'
  main.scrollTop = 215
  function continuous() {
    expect(screen.getByRole('main')).toBe(main)
    expect(screen.getByRole('textbox')).toBe(draft)
    expect(draft.value).toBe('Uncommitted')
    expect(main.scrollTop).toBe(215)
  }
  resize(shell, 769)
  expect(screen.getAllByRole('separator')).toHaveLength(2)
  resize(shell, 767)
  expect(shell.dataset.acTouch).toBe('auto')
  expect(screen.queryByRole('separator')).toBeNull()
  expect(screen.queryByRole('complementary')).toBeNull()
  const workbench = narrowLayout === 'workbench'
  const studio = narrowLayout === 'studio'
  const editorial = narrowLayout === 'editorial'
  expect(Boolean(screen.queryByText('Summary'))).toBe(workbench)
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
  expect(drawer.contains(screen.getByRole('navigation'))).toBe(!workbench)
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
  resize(shell, 768)
  continuous()
  expect(shell.hasAttribute('data-ac-touch')).toBe(false)
  expect(document.querySelector('.ac-Backdrop,[inert],.ac-Portal')).toBeNull()
  expect(document.body.style.overflow).toBe('')
  expect(screen.getAllByRole('separator').map(el => el.getAttribute('aria-valuenow'))).toEqual(['200', '200'])
  expect(write).not.toHaveBeenCalled()
})

it.each(['studio', 'editorial'] as const)('keeps rail-only navigation reachable and respects controlled swipe in %s', narrowLayout => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  const changed = vi.fn()
  const props = { ref, rail, narrowLayout, narrowBreakpoint: 900, onNarrowPaneChange: changed, children: 'Article' }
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

it.each(presets)('keeps SSR and the no-observer fallback readable in %s', narrowLayout => {
  vi.stubGlobal('ResizeObserver', undefined)
  const tree = <main><WorkspaceShell mainAs="div" narrowLayout={narrowLayout} split={split}
    sidebar="Index" inspector="Notes" defaultNarrowPane="sidebar">Body</WorkspaceShell></main>
  expect(renderToString(tree)).toContain('Index')
  render(tree)
  expect(screen.getAllByRole('main')).toHaveLength(1)
  expect(screen.getByText('Body')).toBeTruthy()
  expect(screen.getByText('Notes')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('keeps explicit legacy exclusive and unmounts the inactive pane', () => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} split={split} narrowLayout="legacy" inspector="Notes">Body</WorkspaceShell>)
  resize(ref.current!, 390)
  fireEvent.click(screen.getByRole('button', { name: 'Show inspector' }))
  expect(screen.queryByRole('main')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back to main' }))
  expect(screen.getByRole('main').textContent).toBe('Body')
})

it('uses the same localized return action in the drawer and inspector', () => {
  const resize = observeSize()
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} split={split} narrowLayout="editorial" sidebar="Topics" inspector="Notes"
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

it('restores delayed editor scroll after folding only while the original field keeps focus', () => {
  const resize = observeSize()
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const ref = createRef<HTMLDivElement>()
  render(<WorkspaceShell ref={ref} narrowLayout="workbench"><input /><button>Next</button></WorkspaceShell>)
  const main = screen.getByRole('main')
  screen.getByRole('textbox').focus()
  main.scrollTop = 360
  resize(ref.current!, 320)
  frames.shift()!(0)
  main.scrollTop = 0
  frames.shift()!(16)
  expect(main.scrollTop).toBe(360)
  resize(ref.current!, 1280)
  frames.shift()!(32)
  screen.getByText('Next').focus()
  main.scrollTop = 200
  frames.shift()!(48)
  expect(main.scrollTop).toBe(200)
})

it.each(presets)('restores unfocused reading offsets in both directions in %s', narrowLayout => {
  const resize = observeSize()
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const ref = createRef<HTMLDivElement>()
  render(<div data-testid="host"><WorkspaceShell ref={ref} narrowLayout={narrowLayout}>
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
    frames.shift()!(0)
    main.scrollTop = article.scrollTop = host.scrollTop = 0
    frames.shift()!(16)
    expect([main.scrollTop, article.scrollTop, host.scrollTop]).toEqual([300, 90, 45])
  }
})
