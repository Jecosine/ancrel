import type { ReactNode } from 'react'

export type WorkStatus = 'queued' | 'running' | 'waiting_confirm' | 'done' | 'error' | 'cancelled'

export interface WorkStage {
  id: string
  label: ReactNode
  status: WorkStatus
  startedAt?: number
  endedAt?: number
  durationMs?: number
}

export interface WorkLiveStep {
  id: string
  status: WorkStatus
  label: ReactNode
  startedAt?: number
}

export interface WorkTarget {
  id: string
  label: ReactNode
  value: ReactNode
}

export interface WorkTraceNode {
  id: string
  /** Caller-defined kind (agent, task, subagent, tool, step…). The component never interprets it. */
  kind: string
  title: ReactNode
  status: WorkStatus
  /** Single-line current step used by the compact ticker. */
  liveStep?: WorkLiveStep
  tool?: string
  params?: Record<string, unknown> | ReactNode
  target?: readonly WorkTarget[]
  stages?: readonly WorkStage[]
  startedAt?: number
  endedAt?: number
  durationMs?: number
  result?: ReactNode
  error?: ReactNode
  children?: readonly WorkTraceNode[]
}

export interface WorkGroupSummary {
  running?: number
  waitingConfirm?: number
  total?: number
}

export interface WorkGroup {
  id: string
  label: ReactNode
  kind?: string
  icon?: ReactNode
  summary?: WorkGroupSummary
  nodes: readonly WorkTraceNode[]
}

export interface LiveStepTickerProps {
  status: WorkStatus
  /** Single-line current step summary. When omitted alongside `hint`, the ticker reserves no height. */
  label?: ReactNode
  elapsedMs?: number
  hint?: ReactNode
  onOpenDetail?: () => void
  /** Accessible label for the optional detail action. @default 'Open details' */
  openDetailLabel?: string
  /** Minimum interval between live-region announcements in milliseconds. @default 500 */
  announceIntervalMs?: number
  className?: string
}

export interface WorkDispatchTreeProps {
  label: string
  groups: readonly WorkGroup[]
  expandedIds?: readonly string[]
  defaultExpandedIds?: readonly string[]
  activeId?: string | null
  variant?: 'compact' | 'detailed'
  onExpandedChange?(id: string, open: boolean): void
  onSelect?(id: string): void
  onOpenDetail?(id: string): void
  renderIcon?(node: { kind: string; status: WorkStatus }): ReactNode
  emptyState?: ReactNode
  openDetailLabel?: string
  className?: string
}

export interface ExecutionTracePanelProps {
  label: string
  nodes: readonly WorkTraceNode[]
  selectedId?: string | null
  defaultSelectedId?: string | null
  onSelect?(id: string): void
  expandedIds?: readonly string[]
  defaultExpandedIds?: readonly string[]
  onExpandedChange?(id: string, open: boolean): void
  /** Show the relative-duration timeline below the tree. @default true */
  showTimeline?: boolean
  renderIcon?(node: { kind: string; status: WorkStatus }): ReactNode
  renderNodeMeta?(node: WorkTraceNode): ReactNode
  renderStage?(stage: WorkStage, node: WorkTraceNode): ReactNode
  renderDetail?(node: WorkTraceNode): ReactNode
  emptyState?: ReactNode
  className?: string
}

export interface TraceTimelineProps {
  nodes: readonly WorkTraceNode[]
  label?: string
  selectedId?: string | null
  onSelect?(id: string): void
  className?: string
}
