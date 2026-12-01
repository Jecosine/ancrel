import * as React from 'react'
import { Badge, Disclosure, EmptyState } from '@ancrel/ui'
import type { EventListProps, TranscriptProps } from './types.js'
import { groupEvents } from './group-events.js'

export type * from './types.js'
export { groupEvents } from './group-events.js'
export { createRafEventBuffer } from './buffer.js'

export const EventList = React.forwardRef<HTMLDivElement, EventListProps>(function EventList(
  { events, renderGroup, initialExpandedCount = 50, label = 'Events', className }, ref,
) {
  const groups = React.useMemo(() => groupEvents(events), [events])
  return <div ref={ref} data-ac="EventList" role="region" aria-label={label}
    className={['ac-EventList', className].filter(Boolean).join(' ')}>
    <ol className="ac-EventList-groups">
      {groups.map((group, index) => {
        const first = group.events[0]
        const last = group.events[group.events.length - 1]
        return <li key={group.firstSeq}>
          {renderGroup ? renderGroup(group) : <Disclosure defaultOpen={index < initialExpandedCount}
            summary={<><Badge>{first.kind}</Badge><span className="ac-EventList-meta">
              #{first.seq}{last.seq !== first.seq && `–${last.seq}`}
            </span></>}>
            {group.events.every(event => event.kind === 'delta')
              ? <div className="ac-EventList-text">{group.events.map(event => event.text).join('')}</div>
              : group.events.map(event => <div className="ac-EventList-text" key={event.seq}>
                  {group.events.length > 1 && <span className="ac-EventList-meta">#{event.seq} {event.kind} </span>}
                  {event.text}
                </div>)}
          </Disclosure>}
        </li>
      })}
    </ol>
  </div>
})

export const Transcript = React.forwardRef<HTMLDivElement, TranscriptProps>(function Transcript(
  { messages, renderMessage, label = 'Transcript', className }, ref,
) {
  const pane = React.useRef<HTMLDivElement>(null)
  const following = React.useRef(true)
  React.useImperativeHandle(ref, () => pane.current!, [])
  React.useEffect(() => {
    if (following.current && pane.current) pane.current.scrollTop = pane.current.scrollHeight
  }, [messages])

  return <div ref={pane} data-ac="Transcript" role="log" aria-label={label} tabIndex={0}
    className={['ac-Transcript', className].filter(Boolean).join(' ')}
    onScroll={event => {
      const element = event.currentTarget
      // scrollTop may be fractional even though the height properties are integers.
      following.current = element.scrollHeight - element.clientHeight - element.scrollTop <= 1
    }}>
    {messages.length === 0 && <EmptyState title="No messages" />}
    {messages.map(message => {
      const body = renderMessage ? renderMessage(message) : message.content
      const role = <Badge>{message.role}</Badge>
      return <article key={message.id} className="ac-Transcript-message">
        {['trace', 'tool', 'reasoning'].includes(message.role)
          ? <Disclosure summary={role}><div className="ac-Transcript-body">{body}</div></Disclosure>
          : <>{role}<div className="ac-Transcript-body">{body}</div></>}
      </article>
    })}
  </div>
})
