// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { CollapsibleSplit, computeCollapsibleSplitLayout } from './index.js'
import type { CollapsibleSplitProps, SplitPane } from './types.js'

const panes: readonly [SplitPane, SplitPane] = [
  {
    id: 'work',
    title: 'Work dispatch',
    meta: '2 running',
    defaultSize: 300,
    minSize: 200,
    maxSize: 400,
    children: <div data-testid="work-body">Work content</div>,
  },
  {
    id: 'chat',
    title: 'Conversation',
    defaultSize: 300,
    minSize: 250,
    maxSize: 550,
    children: <div data-testid="chat-body">Chat content</div>,
  },
]

let rect = { width: 600, height: 600 }
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.removeAttribute('style')
  rect = { width: 600, height: 600 }
})

function measure(width: number, height = 600) {
  rect = { width, height }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, rect.width, rect.height),
  )
}

function renderSplit(props: Partial<CollapsibleSplitProps> = {}) {
  return render(<CollapsibleSplit panes={panes} label="Panels" {...props} />)
}

function separator() {
  return document.querySelector<HTMLElement>('[data-ac="CollapsibleSplitSeparator"]')!
}

it('renders defaults during SSR and hydrates with the same markup', () => {
  const html = renderToString(<CollapsibleSplit panes={panes} label="Panels" />)
  expect(html).toContain('role="separator"')
  expect(html).toContain('aria-valuenow="300"')
  expect(html).toContain('aria-expanded="true"')
  expect(html).toContain('Work dispatch')
})

it('collapses each pane from its header button and hides the separator', () => {
  measure(600)
  const onCollapsedChange = vi.fn()
  const view = renderSplit({ onCollapsedChange })
  const workToggle = screen.getByRole('button', { name: /Work dispatch/ })
  const chatToggle = screen.getByRole('button', { name: /Conversation/ })
  const workBody = screen.getByTestId('work-body').parentElement!
  const controls = document.getElementById(workToggle.getAttribute('aria-controls')!)
  expect(controls).toBe(workBody)
  expect(workToggle.getAttribute('aria-expanded')).toBe('true')

  fireEvent.click(workToggle)
  expect(onCollapsedChange).toHaveBeenCalledWith('first', true)
  expect(workToggle.getAttribute('aria-expanded')).toBe('false')
  expect(workBody.hidden).toBe(true)
  expect(separator().hidden).toBe(true)
  expect(separator().tabIndex).toBe(-1)
  expect(view.container.firstElementChild!.getAttribute('data-first')).toBe('collapsed')

  fireEvent.click(workToggle)
  expect(workToggle.getAttribute('aria-expanded')).toBe('true')
  expect(workBody.hidden).toBe(false)
  expect(separator().hidden).toBe(false)
  expect(onCollapsedChange).toHaveBeenLastCalledWith('first', false)

  fireEvent.click(chatToggle)
  expect(separator().hidden).toBe(true)
  expect(view.container.firstElementChild!.getAttribute('data-second')).toBe('collapsed')
})

it('supports defaultCollapsed, non-collapsible panes and a custom header', () => {
  measure(600)
  const staticPanes: readonly [SplitPane, SplitPane] = [
    { ...panes[0], collapsible: false },
    { ...panes[1], defaultCollapsed: true },
  ]
  render(<CollapsibleSplit panes={staticPanes} label="Panels" />)
  expect(screen.queryByRole('button', { name: /Work dispatch/ })).toBeNull()
  expect(screen.getByRole('button', { name: /Conversation/ }).getAttribute('aria-expanded')).toBe('false')
  const regions = screen.getAllByRole('region')
  expect(regions[0].getAttribute('aria-labelledby')).toBeTruthy()
  expect(document.getElementById(regions[0].getAttribute('aria-labelledby')!)!.textContent).toBe('Work dispatch')

  cleanup()
  renderSplit({
    renderHeader: ({ pane, collapsed, toggle, titleId }) => (
      <div>
        <button type="button" aria-expanded={!collapsed} onClick={toggle}>
          <span id={titleId}>{pane.title}</span>
        </button>
      </div>
    ),
  })
  const buttons = screen.getAllByRole('button', { name: 'Work dispatch' })
  fireEvent.click(buttons[0])
  expect(screen.getByTestId('work-body').parentElement!.hidden).toBe(true)
})

it('resizes with the keyboard, reports committed sizes and resets', () => {
  measure(600)
  const onSizeChange = vi.fn()
  const onReset = vi.fn()
  renderSplit({ onSizeChange, onReset })
  const handle = separator()
  expect(handle.getAttribute('aria-orientation')).toBe('vertical')
  expect(handle.getAttribute('aria-valuenow')).toBe('300')
  expect(handle.getAttribute('aria-valuemin')).toBe('200')
  expect(handle.getAttribute('aria-valuemax')).toBe('350')
  expect(handle.getAttribute('aria-controls')).toBe(screen.getByTestId('work-body').parentElement!.id)

  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(handle.getAttribute('aria-valuenow')).toBe('316')
  fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true })
  expect(handle.getAttribute('aria-valuenow')).toBe('268')
  fireEvent.keyDown(handle, { key: 'Home' })
  expect(handle.getAttribute('aria-valuenow')).toBe('200')
  fireEvent.keyDown(handle, { key: 'End' })
  expect(handle.getAttribute('aria-valuenow')).toBe('350')
  fireEvent.keyDown(handle, { key: 'Enter' })
  expect(handle.getAttribute('aria-valuenow')).toBe('300')
  expect(onReset).toHaveBeenCalledTimes(1)
  fireEvent.doubleClick(handle)
  expect(handle.getAttribute('aria-valuenow')).toBe('300')
  expect(onSizeChange).toHaveBeenCalledWith({ first: 316, second: 284 })
  expect(onSizeChange).toHaveBeenLastCalledWith({ first: 300, second: 300 })
  expect(fireEvent.keyDown(handle, { key: 'ArrowDown' })).toBe(true)
})

it('supports vertical orientation with its own axis keys and separator role', () => {
  measure(600, 600)
  const onSizeChange = vi.fn()
  renderSplit({ orientation: 'vertical', onSizeChange })
  const handle = separator()
  expect(handle.getAttribute('aria-orientation')).toBe('horizontal')
  fireEvent.keyDown(handle, { key: 'ArrowDown' })
  expect(handle.getAttribute('aria-valuenow')).toBe('316')
  fireEvent.keyDown(handle, { key: 'ArrowUp' })
  expect(handle.getAttribute('aria-valuenow')).toBe('300')
  expect(fireEvent.keyDown(handle, { key: 'ArrowRight' })).toBe(true)
  expect(onSizeChange).toHaveBeenCalledTimes(2)
})

// jsdom has no PointerEvent constructor or capture implementation.
function pointer(target: EventTarget, type: string, clientX: number, clientY = 0, pointerId = 7, button = 0) {
  const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY, button }),
    { pointerId, pointerType: 'mouse', isPrimary: true })
  fireEvent(target, event)
}
function capture(el: HTMLElement) {
  const set = vi.fn()
  const release = vi.fn()
  Object.assign(el, { setPointerCapture: set, releasePointerCapture: release, hasPointerCapture: () => true })
  return { set, release }
}

it.each(['pointerup', 'pointercancel', 'lostpointercapture', 'blur'])(
  'previews pointer drags and commits exactly once on %s', end => {
    measure(600)
    const onSizeChange = vi.fn()
    renderSplit({ onSizeChange })
    const handle = separator()
    const { set, release } = capture(handle)
    const body = document.body.style
    body.cursor = 'crosshair'
    body.userSelect = 'text'
    body.webkitUserSelect = 'auto'
    pointer(handle, 'pointerdown', 100, 0, 7, 2)
    expect(set).not.toHaveBeenCalled()
    pointer(handle, 'pointerdown', 100)
    expect(set).toHaveBeenCalledWith(7)
    expect(body.cursor).toBe('col-resize')
    expect([body.userSelect, body.webkitUserSelect]).toEqual(['none', 'none'])
    pointer(window, 'pointermove', 140)
    expect(handle.getAttribute('aria-valuenow')).toBe('340')
    expect(onSizeChange).not.toHaveBeenCalled()
    pointer(window, 'pointerup', 20, 0, 99)
    if (end === 'blur') fireEvent(window, new Event('blur'))
    else pointer(handle, end, 140)
    expect(release).toHaveBeenCalledWith(7)
    expect([body.cursor, body.userSelect, body.webkitUserSelect]).toEqual(['crosshair', 'text', 'auto'])
    expect(onSizeChange.mock.calls).toEqual([[{ first: 340, second: 260 }]])
    pointer(window, 'pointermove', 180)
    expect(handle.getAttribute('aria-valuenow')).toBe('340')
  },
)

it('cleans up an in-flight pointer drag on unmount', () => {
  measure(600)
  const onSizeChange = vi.fn()
  const view = renderSplit({ onSizeChange })
  const handle = separator()
  const { release } = capture(handle)
  pointer(handle, 'pointerdown', 100)
  pointer(window, 'pointermove', 160)
  view.unmount()
  pointer(window, 'pointerup', 160)
  expect(release).toHaveBeenCalledWith(7)
  expect(onSizeChange).not.toHaveBeenCalled()
  expect(document.body.style.cursor).toBe('')
})

it('clamps on container resize, keeps an open pane sized, and restores size after expanding', () => {
  measure(600)
  renderSplit()
  const handle = separator()
  fireEvent.keyDown(handle, { key: 'End' })
  expect(handle.getAttribute('aria-valuenow')).toBe('350')
  fireEvent.click(screen.getByRole('button', { name: /Work dispatch/ }))
  expect(handle.hidden).toBe(true)
  rect = { width: 500, height: 600 }
  fireEvent(window, new Event('resize'))
  // After expanding again, the previous size clamps to the new bounds (500 - 250).
  fireEvent.click(screen.getByRole('button', { name: /Work dispatch/ }))
  expect(handle.hidden).toBe(false)
  expect(handle.getAttribute('aria-valuenow')).toBe('250')
  expect(handle.getAttribute('aria-valuemax')).toBe('250')
  expect(handle.getAttribute('aria-valuemin')).toBe('200')
})

it('proportionally relaxes minimums instead of overflowing a smaller container', () => {
  measure(400)
  renderSplit()
  const handle = separator()
  expect(handle.getAttribute('aria-valuemin')).toBe('177')
  expect(handle.getAttribute('aria-valuemax')).toBe('177')
  expect(handle.getAttribute('aria-valuenow')).toBe('177')
  expect(computeCollapsibleSplitLayout(400, 300, panes, 300)).toMatchObject({ first: 177, second: 223 })
})

it('stacks the panes when collapseMode="container" cannot fit both minimums', () => {
  measure(400)
  const view = renderSplit({ collapseMode: 'container' })
  expect(view.container.firstElementChild!.getAttribute('data-stacked')).toBe('true')
  expect(separator().hidden).toBe(true)
  expect(separator().tabIndex).toBe(-1)
  cleanup()
  measure(600)
  const wide = renderSplit({ collapseMode: 'container' })
  expect(wide.container.firstElementChild!.hasAttribute('data-stacked')).toBe(false)
})

it('moves focus back to the toggle when the focused pane is hidden', () => {
  measure(600)
  const view = renderSplit()
  const body = screen.getByTestId('work-body')
  body.tabIndex = 0
  body.focus()
  expect(document.activeElement).toBe(body)
  view.rerender(<CollapsibleSplit panes={panes} label="Panels" collapsed={{ first: true }} />)
  expect(document.activeElement).toBe(screen.getByRole('button', { name: /Work dispatch/ }))
})

it('honours controlled sizes and collapse props', () => {
  measure(600)
  const onSizeChange = vi.fn()
  const onCollapsedChange = vi.fn()
  const view = renderSplit({
    sizes: { first: 240, second: 360 },
    collapsed: { second: true },
    onSizeChange,
    onCollapsedChange,
  })
  const handle = separator()
  expect(handle.hidden).toBe(true)
  view.rerender(<CollapsibleSplit panes={panes} label="Panels"
    sizes={{ first: 240, second: 360 }} collapsed={{}} onSizeChange={onSizeChange} onCollapsedChange={onCollapsedChange} />)
  expect(handle.hidden).toBe(false)
  expect(handle.getAttribute('aria-valuenow')).toBe('240')
  fireEvent.keyDown(handle, { key: 'ArrowRight' })
  expect(onSizeChange).toHaveBeenCalledWith({ first: 256, second: 344 })
  expect(handle.getAttribute('aria-valuenow')).toBe('240')
  fireEvent.click(screen.getByRole('button', { name: /Conversation/ }))
  expect(onCollapsedChange).toHaveBeenCalledWith('second', true)
})

it('keeps access hidden transitions inside act without warnings', () => {
  measure(600)
  expect(() => act(() => { renderSplit() })).not.toThrow()
})
