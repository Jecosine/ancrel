import * as React from 'react'
import { renderToString } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FocusScope, LayerStack, Portal, useDismiss } from './index.js'
import type { DismissOptions } from './types.js'

afterEach(cleanup)

it('ports to body with both automatic scope attributes and removes the host on unmount', () => {
  const { unmount } = render(<div data-theme="light" data-density="compact"><Portal>Portaled</Portal></div>)
  const host = screen.getByText('Portaled')
  expect(host.parentElement).toBe(document.body)
  expect(host.dataset).toMatchObject({ ac: 'Portal', theme: 'light', density: 'compact' })
  unmount()
  expect(host.isConnected).toBe(false)
})

it('tracks independent nearest axes, including changes to an explicit scope outside a custom host', async () => {
  const container = document.createElement('aside')
  document.body.append(container)
  const scopeRef = React.createRef<HTMLSpanElement>()
  const view = render(<div data-theme="light" data-density="compact"><div data-theme="dark">
    <span ref={scopeRef} /></div><Portal scopeRef={scopeRef} container={container}>Panel</Portal>
  </div>)
  const host = screen.getByText('Panel')
  expect(host.parentElement).toBe(container)
  expect(host.dataset).toMatchObject({ theme: 'dark', density: 'compact' })
  scopeRef.current!.parentElement!.removeAttribute('data-theme')
  scopeRef.current!.dataset.density = 'comfortable'
  await waitFor(() => expect(host.dataset).toMatchObject({ theme: 'light', density: 'comfortable' }))
  view.unmount()
  expect(container.childElementCount).toBe(0)
  container.remove()
})

it('produces an inert portal marker during server rendering', () => {
  expect(renderToString(<Portal>Client content</Portal>)).not.toContain('Client content')
})

it('preserves an unscoped source when the destination switches theme or density', async () => {
  const container = document.createElement('section')
  document.body.append(container)
  const view = render(<Portal container={container}>Unscoped</Portal>)
  const host = screen.getByText('Unscoped')
  container.dataset.theme = 'light'
  container.dataset.density = 'compact'
  await waitFor(() => expect(host.dataset).toMatchObject({ theme: 'dark', density: 'comfortable' }))
  view.unmount()
  container.remove()
})

function Layer({ name, dismiss, disabled, children, triggerRef }: {
  name: string
  dismiss: DismissOptions['onDismiss']
  disabled?: boolean
  children?: React.ReactNode
  triggerRef?: DismissOptions['triggerRef']
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  useDismiss({ open: true, layerRef: ref, triggerRef, disabled, onDismiss: dismiss })
  return <Portal><div ref={ref} aria-label={name} role="group">{children}</div></Portal>
}

it('dismisses three initially open nested portals in mount order, one Escape per layer', () => {
  const closed = vi.fn()
  function Branch({ depth }: { depth: number }) {
    const [open, setOpen] = React.useState(true)
    return open && <LayerStack><Layer name={'Layer ' + depth} dismiss={reason => { closed(depth, reason); setOpen(false) }}>
      {depth < 3 && <Branch depth={depth + 1} />}
    </Layer></LayerStack>
  }
  render(<React.StrictMode><Branch depth={1} /></React.StrictMode>)
  expect(screen.getAllByRole('group').map(el => el.getAttribute('aria-label'))).toEqual(['Layer 1', 'Layer 2', 'Layer 3'])
  for (const depth of [3, 2, 1]) {
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryAllByRole('group')).toHaveLength(depth - 1)
    expect(closed).toHaveBeenLastCalledWith(depth, 'escape')
  }
})

it('shares dismissal across React roots, ignores the trigger, and keeps a disabled top layer in place', () => {
  const first = vi.fn()
  const second = vi.fn()
  const triggerRef = React.createRef<HTMLButtonElement>()
  render(<LayerStack><Layer name="Base" dismiss={first} /></LayerStack>)
  const tree = (disabled: boolean) => <><button ref={triggerRef}>Toggle</button>
    <LayerStack><Layer name="Top" triggerRef={triggerRef} disabled={disabled} dismiss={second} /></LayerStack></>
  const top = render(tree(true))
  fireEvent.pointerDown(document.body)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(first).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()
  top.rerender(tree(false))
  fireEvent.pointerDown(screen.getByText('Toggle'))
  fireEvent.pointerDown(screen.getByRole('group', { name: 'Top' }))
  expect(second).not.toHaveBeenCalled()
  fireEvent.pointerDown(screen.getByRole('group', { name: 'Base' }))
  expect(second.mock.calls).toEqual([['outside']])
  expect(first).not.toHaveBeenCalled()
  top.unmount()
  fireEvent.pointerDown(document.body)
  expect(first.mock.calls).toEqual([['outside']])
})

it('enters the first enabled visible control, wraps both Tab boundaries, and restores the trigger', () => {
  render(<button>Launch</button>)
  const trigger = screen.getByText('Launch')
  trigger.focus()
  const view = render(<FocusScope><button disabled>Disabled</button><span hidden><button>Hidden</button></span>
    <button>First</button><button>Last</button></FocusScope>)
  const first = screen.getByText('First')
  const last = screen.getByText('Last')
  expect(document.activeElement).toBe(first)
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(last)
  fireEvent.keyDown(last, { key: 'Tab' })
  expect(document.activeElement).toBe(first)
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'Tab' })
  expect(document.activeElement).toBe(first)
  view.unmount()
  expect(document.activeElement).toBe(trigger)
})

it('focuses the empty scope, respects initialFocusRef, and can disable trapping and restoration', () => {
  const ref = React.createRef<HTMLDivElement>()
  const empty = render(<FocusScope ref={ref}>Nothing to tab to</FocusScope>)
  expect(document.activeElement).toBe(ref.current)
  expect(fireEvent.keyDown(ref.current!, { key: 'Tab' })).toBe(false)
  empty.unmount()
  render(<button>Previous</button>)
  screen.getByText('Previous').focus()
  const initial = React.createRef<HTMLInputElement>()
  const view = render(<FocusScope initialFocusRef={initial} trapped={false} restoreFocus={false}>
    <button>First</button><input ref={initial} /></FocusScope>)
  expect(document.activeElement).toBe(initial.current)
  expect(fireEvent.keyDown(initial.current!, { key: 'Tab' })).toBe(true)
  view.unmount()
  expect(document.activeElement).toBe(document.body)
})

it('restores the outer trigger when nested focus boundaries are removed together', () => {
  render(<button>Open</button>)
  const open = screen.getByText('Open')
  open.focus()
  const view = render(<FocusScope><button>Outer</button><Portal>
    <FocusScope><input aria-label="Inner" /></FocusScope></Portal></FocusScope>)
  expect(document.activeElement).toBe(screen.getByRole('textbox'))
  act(() => view.unmount())
  expect(document.activeElement).toBe(open)
})

it('restores the trigger even when a descendant requests native autofocus', () => {
  render(<button>Launch</button>)
  const trigger = screen.getByRole('button')
  trigger.focus()
  const view = render(<FocusScope><input autoFocus /></FocusScope>)
  expect(document.activeElement).toBe(screen.getByRole('textbox'))
  view.unmount()
  expect(document.activeElement).toBe(trigger)
})

it('wraps at the selected radio even when unchecked radios follow it', () => {
  render(<FocusScope><button>First</button><input type="radio" name="unit" defaultChecked aria-label="Metric" />
    <input type="radio" name="unit" aria-label="Imperial" /></FocusScope>)
  const first = screen.getByText('First')
  fireEvent.keyDown(first, { key: 'Tab', shiftKey: true })
  const radio = screen.getByRole('radio', { name: 'Metric' })
  expect(document.activeElement).toBe(radio)
  fireEvent.keyDown(radio, { key: 'Tab' })
  expect(document.activeElement).toBe(first)
})

it('mirrors nearest touch scope introductions, mutations and removals', async () => {
  const { container } = render(<section><div><Portal>Layer</Portal></div></section>)
  const source = container.querySelector('div')!
  const host = screen.getByText('Layer')
  source.parentElement!.dataset.acTouch = 'auto'
  await waitFor(() => expect(host.dataset.acTouch).toBe('auto'))
  source.dataset.acTouch = 'local'
  await waitFor(() => expect(host.dataset.acTouch).toBe('local'))
  delete source.dataset.acTouch
  await waitFor(() => expect(host.dataset.acTouch).toBe('auto'))
  delete source.parentElement!.dataset.acTouch
  await waitFor(() => expect(host.hasAttribute('data-ac-touch')).toBe(false))
})

it('enters an untrapped scope once and leaves outside focus alone on rerender and close', () => {
  render(<><button>Launch</button><button>Compare</button></>)
  const launch = screen.getByText('Launch')
  const compare = screen.getByText('Compare')
  launch.focus()
  const tree = (name: string) => <FocusScope trapped={false}><button>{name}</button></FocusScope>
  const view = render(tree('Resize'))
  expect(document.activeElement).toBe(screen.getByText('Resize'))
  compare.focus()
  view.rerender(tree('Expand'))
  expect(document.activeElement).toBe(compare)
  view.unmount()
  expect(document.activeElement).toBe(compare)
  launch.focus()
  render(tree('Resize')).unmount()
  expect(document.activeElement).toBe(launch)
})
