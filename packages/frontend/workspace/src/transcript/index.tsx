import * as React from 'react'
import type { EventListProps, TranscriptProps, EventRecord, EventGroup, RafEventBuffer } from './types.js'

export type * from './types.js'

export const EventList = React.forwardRef<HTMLDivElement, EventListProps>(function EventList(_props, _ref) {
  return null
})

export const Transcript = React.forwardRef<HTMLDivElement, TranscriptProps>(function Transcript(_props, _ref) {
  return null
})

export function groupEvents(events: readonly EventRecord[]): EventGroup[]
export function groupEvents(): never {
  throw new Error('Event grouping is pending implementation')
}

export function createRafEventBuffer(onFlush: (events: readonly EventRecord[]) => void): RafEventBuffer
export function createRafEventBuffer(): never {
  throw new Error('Frame batching is pending implementation')
}
