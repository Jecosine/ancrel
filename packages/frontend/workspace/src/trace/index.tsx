import * as React from 'react'
import { Badge, EmptyState, StatusBadge, type Status } from '@ancrel/ui'
import type {
  ExecutionTracePanelProps,
  LiveStepTickerProps,
  TraceTimelineProps,
  WorkDispatchTreeProps,
  WorkLiveStep,
  WorkStage,
  WorkStatus,
  WorkTraceNode,
} from './types.js'

export type * from './types.js'

const badgeStatus: Record<WorkStatus, Status> = {
  queued: 'neutral',
  running: 'info',
  waiting_confirm: 'warning',
  done: 'success',
  error: 'danger',
  cancelled: 'neutral',
}

const statusLabel: Record<WorkStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  waiting_confirm: 'Waiting for confirmation',
  done: 'Done',
  error: 'Error',
  cancelled: 'Cancelled',
}

const shortStatusLabel: Record<WorkStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  waiting_confirm: 'Waiting',
  done: 'Done',
  error: 'Error',
  cancelled: 'Cancelled',
}

const isActiveStatus = (status: WorkStatus) => status === 'running' || status === 'waiting_confirm'

export function formatDuration(ms: number | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return ''
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`
  const seconds = ms / 1000
  if (seconds < 10) return `${Number(seconds.toFixed(1))}s`
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  if (minutes < 60) return `${minutes}m ${String(rest).padStart(2, '0')}s`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
}

function textOf(value: React.ReactNode): string {
  if (value == null || typeof value === 'boolean') return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (React.isValidElement<{ children?: React.ReactNode }>(value)) return textOf(value.props.children)
  return ''
}

function durationOf(node: WorkTraceNode): number | undefined {
  if (node.durationMs != null) return node.durationMs
  if (node.startedAt != null && node.endedAt != null) return node.endedAt - node.startedAt
  return undefined
}

function stageDurationOf(stage: WorkStage): number | undefined {
  if (stage.durationMs != null) return stage.durationMs
  if (stage.startedAt != null && stage.endedAt != null) return stage.endedAt - stage.startedAt
  return undefined
}

function useNow(enabled: boolean) {
  const [now, setNow] = React.useState<number>()
  React.useEffect(() => {
    if (!enabled) {
      setNow(undefined)
      return
    }
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [enabled])
  return now
}

function StatusGlyph({ status }: { status: WorkStatus }) {
  return (
    <span className="ac-WorkStatusGlyph" data-status={status} aria-hidden="true">
      <svg className="ac-WorkStatusGlyph-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
        strokeLinecap="round" strokeLinejoin="round" focusable="false">
        {status === 'running' && <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />}
        {status === 'queued' && <circle cx="8" cy="8" r="5.5" strokeDasharray="2.2 2.4" />}
        {status === 'waiting_confirm' && <><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3.3m0 1.9v.15" /></>}
        {status === 'done' && <><circle cx="8" cy="8" r="5.5" /><path d="m5.4 8.2 1.8 1.8 3.4-3.6" /></>}
        {status === 'error' && <><circle cx="8" cy="8" r="5.5" /><path d="m6 6 4 4m0-4-4 4" /></>}
        {status === 'cancelled' && <><circle cx="8" cy="8" r="5.5" /><path d="M5.6 8h4.8" /></>}
      </svg>
    </span>
  )
}

function ChevronIcon() {
  return (
    <svg className="ac-TraceChevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.25 4.25 10 8l-3.75 3.75" />
    </svg>
  )
}

/* ------------------------------------------------------------------ LiveStepTicker */

function tickerAnnouncement(status: WorkStatus, label: React.ReactNode, hint: React.ReactNode) {
  const parts = [statusLabel[status]]
  const labelText = textOf(label)
  if (labelText) parts.push(labelText)
  const hintText = textOf(hint)
  if (hintText) parts.push(hintText)
  return parts.join(': ')
}

export function LiveStepTicker({
  status,
  label,
  elapsedMs,
  hint,
  onOpenDetail,
  openDetailLabel = 'Open details',
  announceIntervalMs = 500,
  className,
}: LiveStepTickerProps) {
  const announcement = tickerAnnouncement(status, label, hint)
  const latest = React.useRef(announcement)
  latest.current = announcement
  const [live, setLive] = React.useState(announcement)

  React.useEffect(() => {
    if (announcement === live) return
    const delay = Math.max(0, announceIntervalMs)
    if (delay === 0) {
      setLive(announcement)
      return
    }
    const timer = setTimeout(() => setLive(latest.current), delay)
    return () => clearTimeout(timer)
  }, [announcement, live, announceIntervalMs])

  if (label == null && hint == null) return null
  const duration = formatDuration(elapsedMs)
  return (
    <div
      data-ac="LiveStepTicker"
      data-status={status}
      className={['ac-LiveStepTicker', className].filter(Boolean).join(' ')}
    >
      <StatusGlyph status={status} />
      {label != null && <span className="ac-LiveStepTicker-label">{label}</span>}
      {duration && <span className="ac-LiveStepTicker-elapsed">{duration}</span>}
      {hint != null && <span className="ac-LiveStepTicker-hint">{hint}</span>}
      {onOpenDetail && (
        <button type="button" className="ac-LiveStepTicker-detail" onClick={onOpenDetail} aria-label={openDetailLabel}>
          {openDetailLabel}
        </button>
      )}
      <span className="ac-LiveStepTicker-live" role="status" aria-live="polite" aria-atomic="true">{live}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ shared tree helpers */

interface FlatEntry {
  id: string
  node: WorkTraceNode
  level: number
  parentId: string | null
  expandable: boolean
}

function flattenNodes(
  nodes: readonly WorkTraceNode[],
  expanded: ReadonlySet<string>,
  out: FlatEntry[],
  level = 1,
  parentId: string | null = null,
  canExpand?: (node: WorkTraceNode) => boolean,
  includeChildren = true,
): FlatEntry[] {
  for (const node of nodes) {
    const expandable = canExpand ? canExpand(node) : (node.children?.length ?? 0) > 0
    out.push({ id: node.id, node, level, parentId, expandable })
    if (includeChildren && node.children?.length && expanded.has(node.id)) {
      flattenNodes(node.children, expanded, out, level + 1, node.id, canExpand, includeChildren)
    }
  }
  return out
}

function useExpansion(
  controlled: readonly string[] | undefined,
  defaultIds: readonly string[] | undefined,
  autoIds: readonly string[],
  onExpandedChange?: (id: string, open: boolean) => void,
) {
  const [local, setLocal] = React.useState<ReadonlySet<string>>(() => new Set(defaultIds ?? autoIds))
  const expanded = React.useMemo<ReadonlySet<string>>(
    () => controlled ? new Set(controlled) : local,
    [controlled, local],
  )
  function change(id: string, open: boolean) {
    if (controlled === undefined) {
      setLocal(previous => {
        const next = new Set(previous)
        if (open) next.add(id)
        else next.delete(id)
        return next
      })
    }
    onExpandedChange?.(id, open)
  }
  return [expanded, change] as const
}

function useTreeFocus(entries: readonly FlatEntry[], selectedId?: string | null) {
  const [focused, setFocused] = React.useState<string | null>(null)
  const nodes = React.useRef(new Map<string, HTMLElement>())
  const ids = entries.map(entry => entry.id)
  const idsKey = ids.join('\u0000')
  const tabbable = focused && ids.includes(focused)
    ? focused
    : selectedId != null && ids.includes(selectedId)
      ? selectedId
      : ids[0]
  React.useEffect(() => {
    if (focused && !ids.includes(focused)) setFocused(null)
    // idsKey tracks membership changes without depending on a fresh array identity.
  }, [focused, idsKey])
  function focus(id: string) {
    setFocused(id)
    nodes.current.get(id)?.focus()
  }
  function register(id: string) {
    return (element: HTMLElement | null) => {
      if (element) nodes.current.set(id, element)
      else nodes.current.delete(id)
    }
  }
  return { tabbable, focus, register, setFocused }
}

interface TreeKeyContext {
  entries: readonly FlatEntry[]
  index: number
  expanded: ReadonlySet<string>
  onToggle(id: string, open: boolean): void
  onSelect?(id: string): void
  focus(id: string): void
}

function handleTreeKey(event: React.KeyboardEvent<HTMLLIElement>, context: TreeKeyContext) {
  const { entries, index } = context
  const entry = entries[index]
  if (!entry) return
  const move = (target: FlatEntry | undefined) => {
    if (!target) return
    event.preventDefault()
    context.focus(target.id)
  }
  switch (event.key) {
    case 'ArrowDown':
      move(entries[Math.min(entries.length - 1, index + 1)])
      break
    case 'ArrowUp':
      move(entries[Math.max(0, index - 1)])
      break
    case 'Home':
      move(entries[0])
      break
    case 'End':
      move(entries[entries.length - 1])
      break
    case 'ArrowRight': {
      if (!entry.expandable) break
      if (!context.expanded.has(entry.id)) {
        event.preventDefault()
        context.onToggle(entry.id, true)
      } else {
        const child = entries[index + 1]
        if (child && child.parentId === entry.id) move(child)
      }
      break
    }
    case 'ArrowLeft': {
      event.preventDefault()
      if (entry.expandable && context.expanded.has(entry.id)) {
        context.onToggle(entry.id, false)
      } else if (entry.parentId) {
        context.focus(entry.parentId)
      }
      break
    }
    case 'Enter':
    case ' ':
    case 'Spacebar': {
      event.preventDefault()
      if (entry.expandable) context.onToggle(entry.id, !context.expanded.has(entry.id))
      context.onSelect?.(entry.id)
      break
    }
    default:
      break
  }
}

/* ------------------------------------------------------------------ WorkDispatchTree */

function dispatchCanExpand(node: WorkTraceNode, variant: 'compact' | 'detailed') {
  return variant === 'compact'
    ? node.liveStep != null
    : (node.children?.length ?? 0) > 0 || node.liveStep != null
}

export function WorkDispatchTree({
  label,
  groups,
  expandedIds,
  defaultExpandedIds,
  activeId,
  variant = 'compact',
  onExpandedChange,
  onSelect,
  onOpenDetail,
  renderIcon,
  emptyState,
  openDetailLabel,
  className,
}: WorkDispatchTreeProps) {
  const id = React.useId()
  const canExpand = React.useCallback(
    (node: WorkTraceNode) => dispatchCanExpand(node, variant),
    [variant],
  )
  const autoExpanded = React.useMemo(() => {
    const ids: string[] = []
    const visit = (nodes: readonly WorkTraceNode[]) => {
      for (const node of nodes) {
        if (isActiveStatus(node.status) && canExpand(node)) ids.push(node.id)
        if (node.children?.length) visit(node.children)
      }
    }
    for (const group of groups) visit(group.nodes)
    return ids
  }, [groups, canExpand])
  const [expanded, changeExpanded] = useExpansion(expandedIds, defaultExpandedIds, autoExpanded, onExpandedChange)
  const entries = React.useMemo(() => {
    const out: FlatEntry[] = []
    for (const group of groups) {
      flattenNodes(group.nodes, expanded, out, 1, null, canExpand, variant === 'detailed')
    }
    return out
  }, [groups, expanded, canExpand, variant])
  const focusTree = useTreeFocus(entries, activeId)
  const indexById = React.useMemo(
    () => new Map(entries.map((entry, index) => [entry.id, index])),
    [entries],
  )
  const selectable = activeId !== undefined || onSelect !== undefined
  const ticking = entries.some(entry => (
    expanded.has(entry.id)
    && entry.node.liveStep?.startedAt != null
    && isActiveStatus(entry.node.liveStep.status)
  ))
  const now = useNow(ticking)
  const visibleGroups = groups.filter(group => group.nodes.length > 0)

  function renderNode(node: WorkTraceNode, level: number): React.ReactNode {
    const open = expanded.has(node.id)
    const expandable = canExpand(node)
    const selected = activeId === node.id
    const duration = durationOf(node)
    const entryIndex = indexById.get(node.id) ?? 0
    const titleElId = `${id}-node-${entryIndex}-title`
    const statusElId = `${id}-node-${entryIndex}-status`
    const step: WorkLiveStep | undefined = node.liveStep
    const stepElapsed = step?.startedAt != null
      ? (isActiveStatus(step.status)
        ? (now != null ? Math.max(0, now - step.startedAt) : undefined)
        : (duration ?? (node.endedAt != null ? Math.max(0, node.endedAt - step.startedAt) : undefined)))
      : undefined

    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={level}
        aria-expanded={expandable ? open : undefined}
        aria-selected={selectable ? selected : undefined}
        aria-labelledby={`${titleElId} ${statusElId}`}
        tabIndex={focusTree.tabbable === node.id ? 0 : -1}
        ref={focusTree.register(node.id)}
        className={[
          'ac-WorkDispatchTree-item',
          selected ? 'ac-WorkDispatchTree-item--selected' : '',
        ].filter(Boolean).join(' ')}
        data-status={node.status}
        data-selected={selected ? 'true' : undefined}
        onFocus={() => focusTree.setFocused(node.id)}
        onKeyDown={event => handleTreeKey(event, {
          entries,
          index: indexById.get(node.id) ?? 0,
          expanded,
          onToggle: changeExpanded,
          onSelect,
          focus: focusTree.focus,
        })}
      >
        <div
          className="ac-WorkDispatchTree-row"
          data-status={node.status}
          data-open={open ? 'true' : undefined}
          onClick={event => {
            if ((event.target as HTMLElement).closest('button, a, input, select, textarea')) return
            focusTree.setFocused(node.id)
            if (expandable) changeExpanded(node.id, !open)
            onSelect?.(node.id)
          }}
        >
          <span className="ac-WorkDispatchTree-chevron" aria-hidden="true" data-open={open ? 'true' : undefined}>
            {expandable && <ChevronIcon />}
          </span>
          <span className="ac-WorkDispatchTree-icon" aria-hidden="true">
            {renderIcon ? renderIcon({ kind: node.kind, status: node.status }) : <StatusGlyph status={node.status} />}
          </span>
          <span id={titleElId} className="ac-WorkDispatchTree-title">{node.title}</span>
          {variant === 'detailed' && node.tool != null && (
            <span className="ac-WorkDispatchTree-tool">{node.tool}</span>
          )}
          {variant === 'detailed' && duration != null && (
            <span className="ac-WorkDispatchTree-duration">{formatDuration(duration)}</span>
          )}
          <span id={statusElId} className="ac-WorkDispatchTree-status" data-status={node.status} title={statusLabel[node.status]} aria-label={statusLabel[node.status]}>
            <StatusGlyph status={node.status} />
            <span>{shortStatusLabel[node.status]}</span>
          </span>
        </div>
        {open && step && (
          <div className="ac-WorkDispatchTree-expanded">
            <LiveStepTicker
              status={step.status}
              label={step.label}
              elapsedMs={stepElapsed}
              onOpenDetail={onOpenDetail ? () => onOpenDetail(node.id) : undefined}
              openDetailLabel={openDetailLabel}
            />
          </div>
        )}
        {variant === 'detailed' && open && node.children?.length ? (
          <ul role="group" className="ac-WorkDispatchTree-list ac-WorkDispatchTree-list--nested">
            {node.children.map(child => renderNode(child, level + 1))}
          </ul>
        ) : null}
      </li>
    )
  }

  const groupLabelId = (groupId: string) => `${id}-${groupId}-label`

  return (
    <div
      data-ac="WorkDispatchTree"
      data-variant={variant}
      role="tree"
      aria-label={label}
      className={['ac-WorkDispatchTree', className].filter(Boolean).join(' ')}
    >
      {visibleGroups.length === 0 ? (
        <div className="ac-WorkDispatchTree-empty">
          {emptyState ?? <EmptyState title="No work items" />}
        </div>
      ) : visibleGroups.map(group => (
        <div
          key={group.id}
          role="group"
          className="ac-WorkDispatchTree-group"
          aria-labelledby={groupLabelId(group.id)}
        >
          <div className="ac-WorkDispatchTree-groupHeader">
            {group.icon != null && <span className="ac-WorkDispatchTree-groupIcon" aria-hidden="true">{group.icon}</span>}
            <span id={groupLabelId(group.id)} className="ac-WorkDispatchTree-groupLabel">{group.label}</span>
            {group.kind != null && <span className="ac-WorkDispatchTree-groupKind">{group.kind}</span>}
            {group.summary && (
              <span className="ac-WorkDispatchTree-summary">
                {group.summary.running != null && group.summary.running > 0 && (
                  <span className="ac-WorkDispatchTree-count" data-status="running">
                    {group.summary.running} running
                  </span>
                )}
                {group.summary.waitingConfirm != null && group.summary.waitingConfirm > 0 && (
                  <span className="ac-WorkDispatchTree-count" data-status="waiting_confirm">
                    {group.summary.waitingConfirm} waiting
                  </span>
                )}
                {group.summary.total != null && (
                  <span className="ac-WorkDispatchTree-count" data-status="total">
                    {group.summary.total} total
                  </span>
                )}
              </span>
            )}
          </div>
          <ul role="none" className="ac-WorkDispatchTree-list">
            {group.nodes.map(node => renderNode(node, 1))}
          </ul>
        </div>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ ExecutionTracePanel */

function flattenAll(nodes: readonly WorkTraceNode[], out: WorkTraceNode[] = []): WorkTraceNode[] {
  for (const node of nodes) {
    out.push(node)
    if (node.children?.length) flattenAll(node.children, out)
  }
  return out
}

function findNode(nodes: readonly WorkTraceNode[], id: string | null | undefined): WorkTraceNode | undefined {
  if (id == null) return undefined
  for (const node of nodes) {
    if (node.id === id) return node
    const found = node.children?.length ? findNode(node.children, id) : undefined
    if (found) return found
  }
  return undefined
}

function collectParentIds(nodes: readonly WorkTraceNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children?.length) {
      out.push(node.id)
      collectParentIds(node.children, out)
    }
  }
  return out
}

function defaultExpandedIdsOf(nodes: readonly WorkTraceNode[]) {
  return collectParentIds(nodes)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !React.isValidElement(value)
}

export function TraceTimeline({
  nodes,
  label = 'Timeline',
  selectedId,
  onSelect,
  className,
}: TraceTimelineProps) {
  const flat = React.useMemo(() => flattenAll(nodes), [nodes])
  const rows = flat.map(node => {
    const duration = durationOf(node)
    const end = node.endedAt ?? (node.startedAt != null && duration != null ? node.startedAt + duration : undefined)
    const start = node.startedAt ?? (end != null && duration != null ? end - duration : undefined)
    return { node, start, end, duration: duration ?? (start != null && end != null ? end - start : undefined) }
  })
  if (!rows.some(row => row.start != null && row.end != null && row.duration != null && row.duration >= 0)) return null
  let cursor = 0
  for (const row of rows) {
    if (row.start == null && row.duration != null) {
      row.start = cursor
      row.end = cursor + row.duration
      cursor = row.end
    } else if (row.start != null && row.duration != null) {
      if (row.end == null) row.end = row.start + row.duration
      cursor = Math.max(cursor, row.start + row.duration)
    }
  }
  const starts = rows.map(row => row.start).filter((value): value is number => value != null)
  const ends = rows.map(row => row.end).filter((value): value is number => value != null)
  if (!starts.length || !ends.length) return null
  const base = Math.min(...starts)
  const span = Math.max(1, Math.max(...ends) - base)

  return (
    <div
      data-ac="TraceTimeline"
      className={['ac-TraceTimeline', className].filter(Boolean).join(' ')}
      role="region"
      aria-label={label}
    >
      <ol className="ac-TraceTimeline-list">
        {rows.map(({ node, start, end, duration }) => {
          const left = start != null ? ((start - base) / span) * 100 : 0
          const rawWidth = start != null && end != null ? ((end - start) / span) * 100 : 0
          const width = Math.max(1.2, rawWidth)
          const selected = selectedId === node.id
          const durationText = formatDuration(duration)
          const offsetText = start != null && start > base ? `, +${formatDuration(start - base)}` : ''
          const accessible = `${textOf(node.title)} · ${statusLabel[node.status]}${durationText ? ` · ${durationText}` : ''}${offsetText}`
          const content = (
            <>
              <span className="ac-TraceTimeline-title">{node.title}</span>
              <span className="ac-TraceTimeline-track" aria-hidden="true">
                {start != null && end != null && duration != null && duration >= 0 && (
                  <span
                    className="ac-TraceTimeline-bar"
                    data-status={node.status}
                    style={{
                      '--ac-private-trace-start': `${Math.max(0, Math.min(100, left))}%`,
                      '--ac-private-trace-size': `${Math.max(0, Math.min(100 - Math.max(0, left), width))}%`,
                    } as React.CSSProperties}
                  />
                )}
              </span>
              <span className="ac-TraceTimeline-duration">{durationText || '—'}</span>
              <span className="ac-TraceTimeline-status" data-status={node.status}>
                {shortStatusLabel[node.status]}
              </span>
            </>
          )
          return (
            <li key={node.id} className="ac-TraceTimeline-item">
              {onSelect ? (
                <button
                  type="button"
                  className="ac-TraceTimeline-row ac-TraceTimeline-row--interactive"
                  data-status={node.status}
                  data-selected={selected ? 'true' : undefined}
                  aria-pressed={selected}
                  aria-label={accessible}
                  onClick={() => onSelect(node.id)}
                >
                  {content}
                </button>
              ) : (
                <div className="ac-TraceTimeline-row" data-status={node.status} data-selected={selected ? 'true' : undefined}
                  aria-label={accessible} role="group">
                  {content}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function TraceDetail({
  node,
  renderStage,
}: {
  node: WorkTraceNode
  renderStage?: (stage: WorkStage, node: WorkTraceNode) => React.ReactNode
}) {
  const duration = durationOf(node)
  return (
    <div className="ac-ExecutionTracePanel-detailBody">
      <div className="ac-ExecutionTracePanel-detailHeader">
        <StatusBadge status={badgeStatus[node.status]} label={statusLabel[node.status]} />
        <Badge variant="outline">{node.kind}</Badge>
        {duration != null && <span className="ac-ExecutionTracePanel-detailDuration">{formatDuration(duration)}</span>}
      </div>
      <h3 className="ac-ExecutionTracePanel-detailTitle">{node.title}</h3>
      {(node.tool != null || node.target?.length) && (
        <dl className="ac-ExecutionTracePanel-facts">
          {node.tool != null && <><dt className="ac-ExecutionTracePanel-factLabel">Tool</dt><dd className="ac-ExecutionTracePanel-factValue ac-ExecutionTracePanel-mono">{node.tool}</dd></>}
          {node.target?.map(item => (
            <React.Fragment key={item.id}>
              <dt className="ac-ExecutionTracePanel-factLabel">{item.label}</dt>
              <dd className="ac-ExecutionTracePanel-factValue">{item.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
      {node.params != null && (
        <section className="ac-ExecutionTracePanel-section" aria-label="Parameters">
          <h4 className="ac-ExecutionTracePanel-sectionTitle">Parameters</h4>
          {isRecord(node.params)
            ? <pre className="ac-ExecutionTracePanel-code" tabIndex={0}>{JSON.stringify(node.params, null, 2)}</pre>
            : <div className="ac-ExecutionTracePanel-value">{node.params as React.ReactNode}</div>}
        </section>
      )}
      {node.stages?.length ? (
        <section className="ac-ExecutionTracePanel-section" aria-label="Stages">
          <h4 className="ac-ExecutionTracePanel-sectionTitle">Stages</h4>
          <ol className="ac-ExecutionTracePanel-stages">
            {node.stages.map(stage => {
              const stageDuration = stageDurationOf(stage)
              return (
                <li key={stage.id} className="ac-ExecutionTracePanel-stage" data-status={stage.status}>
                  {renderStage ? renderStage(stage, node) : (
                    <>
                      <StatusGlyph status={stage.status} />
                      <span className="ac-ExecutionTracePanel-stageLabel">{stage.label}</span>
                      <span className="ac-ExecutionTracePanel-stageStatus">{shortStatusLabel[stage.status]}</span>
                      {stageDuration != null && (
                        <span className="ac-ExecutionTracePanel-stageDuration">{formatDuration(stageDuration)}</span>
                      )}
                    </>
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      ) : null}
      {node.result != null && (
        <section className="ac-ExecutionTracePanel-section" aria-label="Result">
          <h4 className="ac-ExecutionTracePanel-sectionTitle">Result</h4>
          <div className="ac-ExecutionTracePanel-value">{node.result}</div>
        </section>
      )}
      {node.error != null && (
        <section className="ac-ExecutionTracePanel-section" data-status="error" aria-label="Error">
          <h4 className="ac-ExecutionTracePanel-sectionTitle">Error</h4>
          <div className="ac-ExecutionTracePanel-value ac-ExecutionTracePanel-error">{node.error}</div>
        </section>
      )}
    </div>
  )
}

export function ExecutionTracePanel({
  label,
  nodes,
  selectedId,
  defaultSelectedId,
  onSelect,
  expandedIds,
  defaultExpandedIds,
  onExpandedChange,
  showTimeline = true,
  renderIcon,
  renderNodeMeta,
  renderStage,
  renderDetail,
  emptyState,
  className,
}: ExecutionTracePanelProps) {
  const id = React.useId()
  const firstId = nodes[0]?.id ?? null
  const [localSelected, setLocalSelected] = React.useState<string | null>(
    defaultSelectedId !== undefined ? defaultSelectedId : firstId,
  )
  const selected = selectedId !== undefined ? selectedId : localSelected

  const autoExpanded = React.useMemo(() => defaultExpandedIdsOf(nodes), [nodes])
  const [expanded, changeExpanded] = useExpansion(expandedIds, defaultExpandedIds, autoExpanded, onExpandedChange)
  const entries = React.useMemo(
    () => flattenNodes(nodes, expanded, [], 1, null, node => (node.children?.length ?? 0) > 0),
    [nodes, expanded],
  )
  const focusTree = useTreeFocus(entries, selected)
  const indexById = React.useMemo(
    () => new Map(entries.map((entry, index) => [entry.id, index])),
    [entries],
  )
  const selectedNode = findNode(nodes, selected)

  function select(nodeId: string) {
    if (selectedId === undefined) setLocalSelected(nodeId)
    onSelect?.(nodeId)
  }

  function renderNode(node: WorkTraceNode, level: number): React.ReactNode {
    const open = expanded.has(node.id)
    const expandable = (node.children?.length ?? 0) > 0
    const active = selected === node.id
    const duration = durationOf(node)
    const entryIndex = indexById.get(node.id) ?? 0
    const titleElId = `${id}-node-${entryIndex}-title`
    const statusElId = `${id}-node-${entryIndex}-status`
    return (
      <li
        key={node.id}
        role="treeitem"
        aria-level={level}
        aria-expanded={expandable ? open : undefined}
        aria-selected={active}
        aria-labelledby={`${titleElId} ${statusElId}`}
        tabIndex={focusTree.tabbable === node.id ? 0 : -1}
        ref={focusTree.register(node.id)}
        className={['ac-ExecutionTracePanel-item', active ? 'ac-ExecutionTracePanel-item--selected' : ''].filter(Boolean).join(' ')}
        data-status={node.status}
        data-selected={active ? 'true' : undefined}
        onFocus={() => focusTree.setFocused(node.id)}
        onKeyDown={event => handleTreeKey(event, {
          entries,
          index: indexById.get(node.id) ?? 0,
          expanded,
          onToggle: changeExpanded,
          onSelect: select,
          focus: focusTree.focus,
        })}
      >
        <div
          className="ac-ExecutionTracePanel-row"
          data-status={node.status}
          data-selected={active ? 'true' : undefined}
          onClick={() => {
            focusTree.setFocused(node.id)
            select(node.id)
          }}
        >
          <span
            className="ac-WorkDispatchTree-chevron ac-ExecutionTracePanel-chevron"
            aria-hidden="true"
            data-open={open ? 'true' : undefined}
            onClick={event => {
              if (!expandable) return
              event.stopPropagation()
              changeExpanded(node.id, !open)
            }}
          >
            {expandable && <ChevronIcon />}
          </span>
          <span className="ac-ExecutionTracePanel-icon" aria-hidden="true">
            {renderIcon ? renderIcon({ kind: node.kind, status: node.status }) : <StatusGlyph status={node.status} />}
          </span>
          <span id={titleElId} className="ac-ExecutionTracePanel-rowTitle">{node.title}</span>
          <Badge variant="outline" className="ac-ExecutionTracePanel-kindBadge">{node.kind}</Badge>
          {renderNodeMeta
            ? renderNodeMeta(node)
            : node.tool != null && <span className="ac-ExecutionTracePanel-tool">{node.tool}</span>}
          {duration != null && <span className="ac-ExecutionTracePanel-duration">{formatDuration(duration)}</span>}
          <span id={statusElId} className="ac-ExecutionTracePanel-status" data-status={node.status} aria-label={statusLabel[node.status]}>{shortStatusLabel[node.status]}</span>
        </div>
        {open && node.children?.length ? (
          <ul role="group" className="ac-ExecutionTracePanel-list ac-ExecutionTracePanel-list--nested">
            {node.children.map(child => renderNode(child, level + 1))}
          </ul>
        ) : null}
      </li>
    )
  }

  return (
    <section
      data-ac="ExecutionTracePanel"
      className={['ac-ExecutionTracePanel', className].filter(Boolean).join(' ')}
      aria-label={label}
    >
      {nodes.length === 0 ? (
        <div className="ac-ExecutionTracePanel-empty">
          {emptyState ?? <EmptyState title="No trace nodes" />}
        </div>
      ) : (
        <>
          <div className="ac-ExecutionTracePanel-body">
            <div className="ac-ExecutionTracePanel-tree">
              <div role="tree" aria-label={`${label} tree`} className="ac-ExecutionTracePanel-treeBody">
                <ul role="none" className="ac-ExecutionTracePanel-list">
                  {nodes.map(node => renderNode(node, 1))}
                </ul>
              </div>
            </div>
            <aside className="ac-ExecutionTracePanel-detail" aria-label={`${label} detail`}>
              {selectedNode
                ? renderDetail
                  ? renderDetail(selectedNode)
                  : <TraceDetail node={selectedNode} renderStage={renderStage} />
                : <p className="ac-ExecutionTracePanel-placeholder">Select a step to inspect its detail.</p>}
            </aside>
          </div>
          {showTimeline && (
            <TraceTimeline
              nodes={nodes}
              label={`${label} timeline`}
              selectedId={selected}
              onSelect={select}
              className="ac-ExecutionTracePanel-timeline"
            />
          )}
        </>
      )}
    </section>
  )
}

