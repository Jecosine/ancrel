import { expect, it } from 'vitest'
import { groupEvents } from './group-events.js'
import type { EventRecord } from './types.js'

function event(seq: number, kind = 'delta', runId = 'A', itemId = 'i'): EventRecord {
  return { seq, kind, runId, itemId, text: String(seq) }
}

it('sorts by sequence, replaces duplicates with the last arrival and leaves the input intact', () => {
  const events = Object.freeze([event(5), event(2), event(5, 'notice')])
  const grouped = groupEvents(events)
  expect(grouped.map(group => group.firstSeq)).toEqual([2, 5])
  expect(grouped[1].events[0]).toBe(events[2])
  expect(events.map(e => e.seq)).toEqual([5, 2, 5])
  expect(groupEvents([])).toEqual([])
})

it('bridges reasoning only between deltas of the same item and preserves order in newest-first display', () => {
  const events = ['delta', 'reasoning', 'reasoning', 'delta', 'delta', 'reasoning', 'reasoning', 'notice']
    .map((kind, seq) => event(seq, kind))
  const grouped = groupEvents(events.slice().reverse())
  expect(grouped.map(g => g.events.map(e => e.seq))).toEqual([[0, 1, 2, 3, 4], [5, 6], [7]])
  expect(grouped.reverse().map(g => g.events.map(e => e.seq))).toEqual([[7], [5, 6], [0, 1, 2, 3, 4]])
})

it('splits different tools, runs and items even when a previous identity returns', () => {
  const events = [
    event(0), event(1, 'delta', 'B'), event(2), event(3, 'delta', 'A', 'j'),
    event(4, 'tool:read'), event(5, 'tool:read'), event(6, 'tool:write'),
    event(7, 'tool:write', 'B'), event(8, 'tool:write', 'B', 'other'),
    event(9, 'notice'), event(10, 'notice'),
    event(11, 'tool'), event(12, 'tool'),
    event(13), event(14, 'reasoning'), event(15, 'delta', 'A', 'other'),
  ]
  expect(groupEvents(events).map(g => g.events.map(e => e.seq))).toEqual([
    [0], [1], [2], [3], [4, 5], [6], [7], [8], [9], [10], [11, 12], [13], [14], [15],
  ])
})

it('keeps the first key stable when a long run receives more chunks', () => {
  const events = Array.from({ length: 10_000 }, (_, index) => event(index))
  const first = groupEvents(events.slice(0, 2))[0]
  const [group] = groupEvents(events)
  expect(group.firstSeq).toBe(first.firstSeq)
  expect(group.events).toHaveLength(events.length)
  expect(group.events.at(-1)).toBe(events.at(-1))
})
