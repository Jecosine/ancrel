import { EventList } from '@ancrel/workspace/transcript'

const events = [
  { seq: 1, kind: 'delta', runId: 'build', text: 'Checking ' },
  { seq: 2, kind: 'delta', runId: 'build', text: 'packages' },
  { seq: 3, kind: 'result', runId: 'build', text: 'Passed' },
]

export function Sample({ expanded }: { expanded: boolean }) {
  return <EventList label="Build events" events={events} initialExpandedCount={expanded ? events.length : 0} />
}
