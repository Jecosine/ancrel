import { createRef } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Tabs, TabList, Tab, TabPanel } from './index.js'
import type { TabsProps } from './types.js'

afterEach(cleanup)

function Sections(props: TabsProps) {
  return <Tabs {...props}>
    <TabList aria-label="Document">
      <Tab value="outline">Outline</Tab><Tab value="notes" disabled>Notes</Tab><Tab value="text">Text</Tab>
    </TabList>
    <TabPanel value="outline">Outline content</TabPanel><TabPanel value="notes">Notes content</TabPanel>
    <TabPanel value="text"><input aria-label="Text content" /></TabPanel>
  </Tabs>
}

it('selects the first enabled tab by default and associates every panel with its own tab', () => {
  render(<Sections />)
  expect(screen.getByRole('tabpanel', { name: 'Outline' }).textContent).toBe('Outline content')
  for (const tab of screen.getAllByRole('tab')) {
    const panel = document.getElementById(tab.getAttribute('aria-controls')!)!
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
    expect(tab.tabIndex).toBe(tab.textContent === 'Outline' ? 0 : -1)
    expect(panel.hidden).toBe(tab.textContent !== 'Outline')
  }
})

it.each([
  ['horizontal', 'ArrowRight', 'ArrowLeft', 'ArrowDown'],
  ['vertical', 'ArrowDown', 'ArrowUp', 'ArrowRight'],
] as const)('roves %s focus, skips disabled items and activates only on Enter or Space', (orientation, next, prev, other) => {
  const change = vi.fn()
  render(<Sections defaultValue="text" orientation={orientation} onValueChange={change} />)
  const [outline, notes, text] = screen.getAllByRole('tab')
  expect(screen.getByRole('tablist').getAttribute('aria-orientation')).toBe(orientation)
  act(() => text.focus())
  fireEvent.keyDown(text, { key: other })
  expect(document.activeElement).toBe(text)
  fireEvent.keyDown(text, { key: next })
  expect(document.activeElement).toBe(outline)
  expect([outline.tabIndex, notes.tabIndex, text.tabIndex]).toEqual([0, -1, -1])
  fireEvent.keyDown(outline, { key: prev })
  expect(document.activeElement).toBe(text)
  fireEvent.keyDown(text, { key: 'Home' })
  expect(document.activeElement).toBe(outline)
  fireEvent.keyDown(outline, { key: 'End' })
  expect(document.activeElement).toBe(text)
  fireEvent.keyDown(text, { key: prev })
  expect(document.activeElement).toBe(outline)
  expect(change).not.toHaveBeenCalled()
  expect(screen.getByRole('tabpanel', { name: 'Text' })).toBeTruthy()
  fireEvent.keyDown(outline, { key: 'Enter' })
  expect(screen.getByRole('tabpanel', { name: 'Outline' })).toBeTruthy()
  fireEvent.keyDown(outline, { key: next })
  fireEvent.keyDown(text, { key: ' ' })
  fireEvent.click(text)
  expect(change.mock.calls).toEqual([['outline'], ['text']])
})

it('keeps controlled selection until its owner updates and preserves inactive panel state', () => {
  const change = vi.fn()
  const { rerender } = render(<Sections value="text" onValueChange={change} />)
  const input = screen.getByRole<HTMLInputElement>('textbox')
  fireEvent.change(input, { target: { value: 'Draft' } })
  fireEvent.click(screen.getByRole('tab', { name: 'Notes' }))
  expect(change).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('tab', { name: 'Outline' }))
  expect(change.mock.calls).toEqual([['outline']])
  expect(screen.getByRole('tabpanel', { name: 'Text' })).toBeTruthy()
  rerender(<Sections value="outline" onValueChange={change} />)
  expect(screen.queryByRole('textbox')).toBeNull()
  rerender(<Sections value="text" onValueChange={change} />)
  expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('Draft')
})

it('honors DOM props, refs and cancellation and isolates repeated values in adjacent groups', () => {
  const rootRef = createRef<HTMLDivElement>()
  const listRef = createRef<HTMLDivElement>()
  const tabRef = createRef<HTMLButtonElement>()
  const panelRef = createRef<HTMLDivElement>()
  const submit = vi.fn(event => event.preventDefault())
  render(<form onSubmit={submit}>
    <Tabs ref={rootRef} defaultValue="outline">
      <TabList ref={listRef} aria-label="Custom">
        <Tab ref={tabRef} id="outline-tab" value="outline" onKeyDown={e => e.preventDefault()}>Outline</Tab>
        <Tab value="text" onClick={e => e.preventDefault()}>Text</Tab>
      </TabList>
      <TabPanel ref={panelRef} id="outline-panel" value="outline">Outline content</TabPanel>
      <TabPanel value="text">Text content</TabPanel>
    </Tabs>
    <Sections /><Sections />
  </form>)
  const tabs = within(listRef.current!).getAllByRole('tab')
  expect(rootRef.current?.contains(listRef.current)).toBe(true)
  expect(tabRef.current).toBe(tabs[0])
  expect(tabs[0].getAttribute('aria-controls')).toBe(panelRef.current?.id)
  expect(panelRef.current?.getAttribute('aria-labelledby')).toBe('outline-tab')
  act(() => tabs[0].focus())
  fireEvent.keyDown(tabs[0], { key: 'End' })
  expect(document.activeElement).toBe(tabs[0])
  fireEvent.click(tabs[1])
  expect(tabs[0].getAttribute('aria-selected')).toBe('true')
  expect(submit).not.toHaveBeenCalled()
  const ids = screen.getAllByRole('tab').map(tab => tab.id)
  expect(new Set(ids).size).toBe(ids.length)
})

it('recovers a tab stop when a focused tab becomes disabled or disappears', () => {
  const group = (disabled: boolean, showLast: boolean) => <Tabs>
    <TabList aria-label="Colors"><Tab value="red" disabled={disabled}>Red</Tab>
      {showLast && <Tab value="blue">Blue</Tab>}</TabList>
    <TabPanel value="red">Red ink</TabPanel><TabPanel value="blue">Blue ink</TabPanel>
  </Tabs>
  const { rerender } = render(group(true, true))
  expect(screen.getByRole('tab', { selected: true }).textContent).toBe('Blue')
  act(() => screen.getByRole('tab', { name: 'Blue' }).focus())
  rerender(group(false, false))
  expect(screen.getByRole('tab', { selected: true }).tabIndex).toBe(0)
  expect(screen.getByRole('tabpanel').textContent).toBe('Red ink')
})

it('skips disabled endpoints and restores the selected tab stop after leaving the list', () => {
  render(<Tabs defaultValue="middle">
    <TabList aria-label="Pages">
      <Tab value="first" disabled>First</Tab><Tab value="middle">Middle</Tab>
      <Tab value="next">Next</Tab><Tab value="last" disabled>Last</Tab>
    </TabList>
    <TabPanel value="middle">Page</TabPanel>
  </Tabs>)
  const middle = screen.getByRole('tab', { name: 'Middle' })
  const next = screen.getByRole('tab', { name: 'Next' })
  act(() => middle.focus())
  fireEvent.keyDown(middle, { key: 'End' })
  expect(document.activeElement).toBe(next)
  fireEvent.keyDown(next, { key: 'Home' })
  expect(document.activeElement).toBe(middle)
  fireEvent.keyDown(middle, { key: 'End' })
  act(() => screen.getByRole('tabpanel').focus())
  expect([middle.tabIndex, next.tabIndex]).toEqual([0, -1])
})

it('has no tab stop or selected panel when every tab is disabled', () => {
  render(<Tabs defaultValue="one">
    <TabList aria-label="Pages"><Tab value="one" disabled>One</Tab></TabList>
    <TabPanel value="one">First page</TabPanel>
  </Tabs>)
  const tab = screen.getByRole('tab')
  expect(tab.tabIndex).toBe(-1)
  expect(tab.getAttribute('aria-selected')).toBe('false')
  expect(screen.queryByRole('tabpanel')).toBeNull()
})
