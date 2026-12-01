import * as React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Dialog } from './index.js'
import { Drawer } from '../drawer/index.js'

afterEach(cleanup)

for (const Component of [Dialog, Drawer]) {
  it('wires the ' + (Component === Dialog ? 'dialog' : 'drawer') + ' name, description, footer, ref and busy guard', () => {
    const change = vi.fn()
    const ref = React.createRef<HTMLDivElement>()
    const tree = (open: boolean, busy = false) =>
      <Component ref={ref} open={open} busy={busy} title="Publish" description="Choose a version" footer="Actions"
        onOpenChange={change} className="ac-Example"><input aria-label="Version" /></Component>
    const view = render(tree(false))
    expect(screen.queryByRole('dialog')).toBeNull()
    view.rerender(tree(true, true))
    const panel = screen.getByRole('dialog', { name: 'Publish', description: 'Choose a version' })
    expect(panel).toBe(ref.current)
    expect(panel.classList.contains('ac-Example')).toBe(true)
    expect(panel.getAttribute('aria-modal')).toBe('true')
    expect(within(panel).getByText('Actions')).toBeTruthy()
    const close = within(panel).getByRole('button', { name: 'Close' }) as HTMLButtonElement
    expect(close.disabled).toBe(true)
    fireEvent.click(close)
    fireEvent.keyDown(panel, { key: 'Escape' })
    fireEvent.pointerDown(panel.parentElement!)
    fireEvent.click(panel.parentElement!)
    expect(change).not.toHaveBeenCalled()
    view.rerender(tree(true))
    fireEvent.pointerDown(panel)
    expect(change).not.toHaveBeenCalled()
    fireEvent.pointerDown(panel.parentElement!)
    fireEvent.click(panel.parentElement!)
    fireEvent.click(close)
    fireEvent.keyDown(panel, { key: 'Escape' })
    expect(change.mock.calls).toEqual([[false], [false], [false], [false]])
    view.rerender(tree(false))
    expect(ref.current).toBeNull()
  })
}

it('returns focus one modal at a time and prevents Escape through a busy child', () => {
  function App() {
    const [outer, setOuter] = React.useState(false)
    const [inner, setInner] = React.useState(false)
    const [busy, setBusy] = React.useState(true)
    return <><button onClick={() => setOuter(true)}>Inspect</button>
      <Drawer open={outer} title="Details" onOpenChange={setOuter}>
        <button onClick={() => setInner(true)}>Edit</button>
        <Dialog busy={busy} open={inner} onOpenChange={setInner} title="Editor">
          <button onClick={() => setBusy(false)}>Ready</button>
        </Dialog>
      </Drawer></>
  }
  render(<App />)
  const trigger = screen.getByText('Inspect')
  trigger.focus()
  fireEvent.click(trigger)
  const edit = screen.getByText('Edit')
  edit.focus()
  fireEvent.click(edit)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(screen.getAllByRole('dialog')).toHaveLength(2)
  fireEvent.click(screen.getByText('Ready'))
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(edit)
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(document.activeElement).toBe(trigger)
})
