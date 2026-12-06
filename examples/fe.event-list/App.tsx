'use client'

import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Disclosure, type Tone } from '@ancrel/ui'
import { createRafEventBuffer, EventList, groupEvents } from '@ancrel/workspace/transcript'
import type { EventGroup, EventRecord, RafEventBuffer } from '@ancrel/workspace/transcript'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

const initial: EventRecord[] = [
  { seq: 1, kind: 'notice', runId: 'run-1282', text: 'Run started for build #1282' },
  { seq: 2, kind: 'reasoning', runId: 'run-1282', itemId: 'plan', text: 'The failing step is the unit suite. Read the log before the source.' },
  { seq: 3, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'Reading ' },
  { seq: 4, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'the build log.' },
]

const times = new Map([[1, '10:04:05'], [2, '10:04:06'], [3, '10:04:08'], [5, '10:04:11'], [6, '10:04:19']])

function levelTone(kind: string): Tone {
  if (kind === 'error') return 'danger'
  if (kind === 'notice') return 'info'
  if (kind === 'reasoning') return 'warning'
  if (kind.startsWith('tool')) return 'accent'
  return 'neutral'
}

function renderGroup(group: EventGroup) {
  const events = group.events
  const first = events[0]
  const last = events[events.length - 1]
  const time = times.get(group.firstSeq)
  return <Disclosure defaultOpen summary={<span className="ac-EventExample-summary">
    <Badge tone={levelTone(first.kind)}>{first.kind}</Badge>
    <span className="ac-EventExample-meta">#{group.firstSeq}{last.seq !== first.seq && `–${last.seq}`}</span>
    {time && <time className="ac-EventExample-meta" dateTime={time}>{time}</time>}
  </span>}>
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
    buffer.current?.push({ seq: 6, kind: 'tool:write', runId: 'run-1282', text: 'Not yet available' })
    buffer.current?.push({ seq: 5, kind: 'tool:read', runId: 'run-1282', text: 'build-1282.log (412 lines)' })
    buffer.current?.push({ seq: 6, kind: 'tool:write', runId: 'run-1282', text: 'src/split/widths.ts · +6 −2' })
  }
  return <div className="ac-EventExample">
    <div className="ac-EventExample-toolbar">
      <Button onClick={addBatch}>Receive batch</Button>
      <div className="ac-ButtonGroup" role="group" aria-label="Event order">
        <Button aria-pressed={!newest} onClick={() => setNewest(false)}>Oldest first</Button>
        <Button aria-pressed={newest} onClick={() => setNewest(true)}>Newest first</Button>
      </div>
    </div>
    {newest ? <ol className="ac-EventList-groups" aria-label="Updates">{groupEvents(events).reverse().map(group =>
      <li key={group.firstSeq}>{renderGroup(group)}</li>)}</ol>
      : <EventList events={events} label="Updates" renderGroup={renderGroup} />}
  </div>
}
