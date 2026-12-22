import type { ReactNode } from 'react'
import type { Status, Tone } from '@ancrel/ui'

export interface PolicyTierOption<T extends string = string> {
  id: T
  label: ReactNode
  description?: ReactNode
  icon?: ReactNode
  tone?: Tone
}

export interface ScopePolicyNode<T extends string = string> {
  id: string
  /** Caller-defined scope kind (host, workspace, session…). Never interpreted by the component. */
  kind: string
  label: ReactNode
  meta?: ReactNode
  status?: { status: Status; label: string }
  disabled?: boolean
  children?: readonly ScopePolicyNode<T>[]
}

export interface ScopePolicyOverride<T extends string = string> {
  subscribed?: boolean
  tier?: T
}

export interface ScopePolicyMatrixLabels {
  scopeColumn: string
  subscribedColumn: string
  tierColumn: string
  sourceColumn: string
  actionsColumn: string
  defaultScope: string
  subscribe: string
  tier: string
  override: string
  inherited: string
  from: string
  defaultSource: string
  reset: string
  resetToInherited: string
  expand: string
  collapse: string
  empty: string
}

export interface ScopePolicyMatrixProps<T extends string = string> {
  label: string
  /** Root scopes. Collection name avoids the reserved "scopes" identifier in this codebase. */
  scopeNodes: readonly ScopePolicyNode<T>[]
  /** Selectable tiers, supplied and localized by the caller. */
  tiers: readonly PolicyTierOption<T>[]
  /** Root policy all non-overridden rows inherit from. */
  defaultPolicy?: { subscribed: boolean; tier: T }
  /** Explicit overrides keyed by scope id. Absent fields inherit from the parent path. */
  overrides?: Readonly<Record<string, ScopePolicyOverride<T>>>
  onOverrideChange?(scopeId: string, next: ScopePolicyOverride<T>): void
  onResetOverride?(scopeId: string): void
  expandedIds?: readonly string[]
  defaultExpandedIds?: readonly string[]
  onExpandedChange?(id: string, open: boolean): void
  /** `compact` fits a 310–350px sidebar; `detailed` renders the columned matrix. @default 'detailed' */
  variant?: 'compact' | 'detailed'
  filter?: ReactNode
  actions?: ReactNode
  renderIcon?(node: ScopePolicyNode<T>): ReactNode
  renderRowActions?(node: ScopePolicyNode<T>): ReactNode
  labels?: Partial<ScopePolicyMatrixLabels>
  emptyState?: ReactNode
  className?: string
}

export interface PolicyResolutionEvent {
  id: string
  at: string | number
  scopeId: string
  scopePath: ReactNode
  eventKind: string
  summary?: ReactNode
  outcome: string
  outcomeLabel: ReactNode
  outcomeTone?: Tone
  matchedRule?: ReactNode
  detail?: ReactNode
}

export interface PolicyResolutionListProps {
  label: string
  events: readonly PolicyResolutionEvent[]
  emptyState?: ReactNode
  className?: string
}
