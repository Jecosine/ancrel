import type { ReactNode } from 'react'

export interface EventRecord {
  seq: number
  kind: string
  runId?: string
  itemId?: string
  text?: string
}

/** The first sequence number is the stable group key. */
export interface EventGroup {
  firstSeq: number
  events: readonly EventRecord[]
}

export interface EventListProps {
  events: readonly EventRecord[]
  renderGroup?(group: EventGroup): ReactNode
  initialExpandedCount?: number
  label?: string
  className?: string
}

export interface TranscriptMessage {
  id: string
  role: string
  content: ReactNode
}

export interface TranscriptProps {
  messages: readonly TranscriptMessage[]
  renderMessage?(message: TranscriptMessage): ReactNode
  label?: string
  className?: string
}

export interface RafEventBuffer {
  push(event: EventRecord): void
  flush(): void
  dispose(): void
}
