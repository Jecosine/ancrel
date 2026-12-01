import type { EventGroup, EventRecord } from './types.js'

function sameItem(left: EventRecord, right: EventRecord) {
  return left.runId === right.runId && left.itemId === right.itemId
}

export function groupEvents(events: readonly EventRecord[]): EventGroup[] {
  const unique = new Map<number, EventRecord>()
  for (const event of events) unique.set(event.seq, event)
  const ordered = [...unique.values()].sort((left, right) => left.seq - right.seq)
  const groups: EventGroup[] = []
  let start = 0
  while (start < ordered.length) {
    const first = ordered[start]
    let end = start + 1
    if (first.kind === 'delta' || first.kind === 'reasoning' ||
        first.kind === 'tool' || first.kind.startsWith('tool:')) {
      while (end < ordered.length && sameItem(first, ordered[end])) {
        if (ordered[end].kind === first.kind) {
          end++
          continue
        }
        // Keep intervening reasoning with the delta only when that same item resumes.
        if (first.kind === 'delta' && ordered[end].kind === 'reasoning') {
          let next = end + 1
          while (next < ordered.length && sameItem(first, ordered[next]) && ordered[next].kind === 'reasoning') next++
          if (next < ordered.length && sameItem(first, ordered[next]) && ordered[next].kind === 'delta') {
            end = next + 1
            continue
          }
        }
        break
      }
    }
    groups.push({ firstSeq: first.seq, events: ordered.slice(start, end) })
    start = end
  }
  return groups
}
