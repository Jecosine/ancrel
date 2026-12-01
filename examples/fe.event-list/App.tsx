'use client'

import { useEffect, useRef, useState } from 'react'
import { Button, Disclosure } from '@ancrel/ui'
import { createRafEventBuffer, EventList, groupEvents } from '@ancrel/workspace/transcript'
import type { EventGroup, EventRecord, RafEventBuffer } from '@ancrel/workspace/transcript'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

const initial: EventRecord[] = [
  { seq: 1, kind: 'delta', runId: 'a', text: 'Read' },
  { seq: 2, kind: 'delta', runId: 'a', text: 'y' },
]

const times = new Map([[1, '10:04:05'], [3, '10:04:08'], [4, '10:04:11']])

function renderGroup(group: EventGroup) {
  const events = group.events
  const time = times.get(group.firstSeq)
  return <Disclosure defaultOpen summary={<>
    {events[0].kind} <span className="ac-EventExample-meta">#{group.firstSeq}</span>
    {time && <time className="ac-EventExample-meta" dateTime={time}>{time}</time>}
  </>}>
    {events.map(event => event.text).join('')}
  </Disclosure>
}

export default function App() {
  const [events, setEvents] = useState<readonly EventRecord[]>(initial)
  const [newest, setNewest] = useState(false)
  const buffer = useRef<RafEventBuffer | null>(null)
  useEffect(() => {
    const stream = createRafEventBuffer(setEvents)
    initial.forEach(stream.push)
    buffer.current = stream
    return () => { stream.dispose(); buffer.current = null }
  }, [])
  function addBatch() {
    buffer.current?.push({ seq: 4, kind: 'tool:read', text: 'Not yet available' })
    buffer.current?.push({ seq: 3, kind: 'notice', text: 'Opened' })
    buffer.current?.push({ seq: 4, kind: 'tool:read', text: 'Complete' })
  }
  return <>
    <Button onClick={addBatch}>Receive batch</Button>
    <Button aria-pressed={newest} onClick={() => setNewest(!newest)}>Newest first</Button>
    {newest ? <ol aria-label="Updates">{groupEvents(events).reverse().map(group =>
      <li key={group.firstSeq}>{renderGroup(group)}</li>)}</ol>
      : <EventList events={events} label="Updates" renderGroup={renderGroup} />}
  </>
}
