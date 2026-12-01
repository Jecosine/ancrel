// @vitest-environment jsdom
import { StrictMode, createRef, useEffect } from 'react'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createRafEventBuffer, EventList, Transcript } from './index.js'
import type { EventRecord } from './types.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('opens at most 50 groups initially, accepts a lower cap and localized group rendering', () => {
  const events = Array.from({ length: 65 }, (_, seq) => ({ seq, kind: 'notice', text: String(seq) }))
  const ref = createRef<HTMLDivElement>()
  const view = render(<EventList ref={ref} className="layout" events={events} label="Updates" />)
  expect(ref.current).toBe(view.getByRole('region', { name: 'Updates' }))
  expect(ref.current?.classList.contains('layout')).toBe(true)
  expect(view.getAllByRole('button', { expanded: true })).toHaveLength(50)
  expect(view.getAllByRole('button', { expanded: false })).toHaveLength(15)
  view.rerender(<EventList key="new" events={events.slice(0, 2)} initialExpandedCount={1} />)
  expect(view.getAllByRole('button', { expanded: true })).toHaveLength(1)
  view.rerender(<EventList events={events.slice(0, 2)} renderGroup={group => <time>{group.firstSeq + 100}</time>} />)
  expect(view.getByText('101').tagName).toBe('TIME')
})

it('renders long delta text intact and preserves a disclosure toggle when out-of-order chunks arrive', () => {
  const longText = 'long word '.repeat(10_000) + '\nend'
  const events = [{ seq: 2, kind: 'delta', text: longText }]
  const view = render(<EventList events={events} initialExpandedCount={0} />)
  const trigger = view.getByRole('button', { name: 'delta #2' })
  fireEvent.click(trigger)
  view.rerender(<EventList events={[{ seq: 4, kind: 'delta', text: '!' }, ...events,
    { seq: 3, kind: 'delta', text: '?' }]} initialExpandedCount={0} />)
  expect(view.getByRole('button', { expanded: true })).toBe(trigger)
  expect(view.container.querySelector('.ac-EventList-text')?.textContent).toBe(longText + '?!')
})

it('cancels every outstanding frame across strict-mode mount/unmount cycles', () => {
  let id = 0
  const frames = new Map<number, FrameRequestCallback>()
  const request = vi.fn((callback: FrameRequestCallback) => { frames.set(++id, callback); return id })
  const cancel = vi.fn((id: number) => frames.delete(id))
  vi.stubGlobal('requestAnimationFrame', request)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  const publish = vi.fn()
  function Subscriber() {
    useEffect(() => {
      const buffer = createRafEventBuffer(publish)
      for (let seq = 100; seq >= 0; seq--) buffer.push({ seq, kind: 'delta' })
      return buffer.dispose
    }, [])
    return null
  }
  for (let index = 0; index < 25; index++) {
    const view = render(<StrictMode><Subscriber /></StrictMode>)
    expect(frames.size).toBe(1)
    const pending = [...frames.values()][0]
    view.unmount()
    expect(frames.size).toBe(0)
    pending(0)
  }
  expect(request.mock.calls.length).toBeGreaterThanOrEqual(25)
  expect(cancel).toHaveBeenCalledTimes(request.mock.calls.length)
  expect(publish).not.toHaveBeenCalled()
})

it('deduplicates a burst into one animation frame with the newest replacement', () => {
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const publish = vi.fn()
  const buffer = createRafEventBuffer(publish)
  for (let seq = 200; seq >= 1; seq--) buffer.push({ seq, kind: 'tool' })
  buffer.push({ seq: 1, kind: 'delta' })
  expect(frames).toHaveLength(1)
  frames[0](0)
  const snapshot: EventRecord[] = publish.mock.calls[0][0]
  expect(snapshot).toHaveLength(200)
  expect(snapshot[0]).toEqual({ seq: 1, kind: 'delta' })
  expect(snapshot.at(-1)?.seq).toBe(200)
  buffer.dispose()
})

it('renders arbitrary roles, body slots, default empty state and collapsible traces', () => {
  const ref = createRef<HTMLDivElement>()
  const view = render(<Transcript label="Conversation" ref={ref} messages={[]} />)
  expect(ref.current).toBe(view.getByRole('log', { name: 'Conversation' }))
  expect(view.getByText('No messages')).toBeTruthy()
  const messages = [{ id: 'a', role: 'Editor', content: <em>Draft</em> },
    { id: 'b', role: 'trace', content: 'Checked' }]
  view.rerender(<Transcript ref={ref} messages={messages} />)
  expect(view.getByText('Draft').tagName).toBe('EM')
  expect(view.getByRole('button', { expanded: false }).textContent).toBe('trace')
  fireEvent.click(view.getByRole('button', { name: 'trace' }))
  view.rerender(<Transcript ref={ref} messages={messages} renderMessage={m => <strong>{m.content}</strong>} />)
  expect(view.getByRole('button', { expanded: true })).toBeTruthy()
  expect(within(view.getAllByRole('article')[1]).getByText('Checked').tagName).toBe('STRONG')
})

it('follows new messages inside its pane until the reader scrolls up and resumes at the bottom', () => {
  const messages = [{ id: 'a', role: 'Author', content: 'Hello' }]
  const view = render(<Transcript messages={messages} />)
  const pane = view.getByRole('log')
  Object.defineProperties(pane, { scrollHeight: { value: 1000 }, clientHeight: { value: 200 } })
  view.rerender(<Transcript messages={[...messages]} />)
  expect(pane.scrollTop).toBe(1000)
  pane.scrollTop = 300
  fireEvent.scroll(pane)
  view.rerender(<Transcript messages={[...messages, { id: 'b', role: 'Peer', content: 'Hi' }]} />)
  expect(pane.scrollTop).toBe(300)
  pane.scrollTop = 799.5
  fireEvent.scroll(pane)
  view.rerender(<Transcript messages={[...messages]} />)
  expect(pane.scrollTop).toBe(1000)
})
