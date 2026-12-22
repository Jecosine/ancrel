import * as React from 'react'
import { Badge, Button, Checkbox, EmptyState, IconButton, Select, StatusBadge } from '@ancrel/ui'
import { useContainerSize } from '../narrow.js'
import type {
  PolicyResolutionEvent,
  PolicyResolutionListProps,
  ScopePolicyMatrixLabels,
  ScopePolicyMatrixProps,
  ScopePolicyNode,
  ScopePolicyOverride,
} from './types.js'

export type * from './types.js'

const defaultLabels: ScopePolicyMatrixLabels = {
  scopeColumn: 'Scope',
  subscribedColumn: 'Subscribed',
  tierColumn: 'Tier',
  sourceColumn: 'Source',
  actionsColumn: 'Actions',
  defaultScope: 'Global default',
  subscribe: 'Subscribe',
  tier: 'Tier',
  override: 'Override',
  inherited: 'Inherited',
  from: 'from',
  defaultSource: 'Global default',
  reset: 'Reset',
  resetToInherited: 'Reset to inherited',
  expand: 'Expand',
  collapse: 'Collapse',
  empty: 'No scopes',
}

function textOf(value: React.ReactNode): string {
  if (value == null || typeof value === 'boolean') return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (Array.isArray(value)) return value.map(textOf).join(' ')
  if (React.isValidElement<{ children?: React.ReactNode }>(value)) return textOf(value.props.children)
  return ''
}

function labelOf(node: { id: string; label: React.ReactNode }): string {
  return textOf(node.label).trim() || node.id
}

interface ResolvedRow<T extends string> {
  node: ScopePolicyNode<T>
  depth: number
  path: string
  effective: { subscribed: boolean; tier: T }
  ownOverride?: ScopePolicyOverride<T>
  inheritedFrom: { id: string; label: string } | null
  visible: boolean
  hasChildren: boolean
  descendantIds: string[]
}

function resolveRows<T extends string>(
  nodes: readonly ScopePolicyNode<T>[],
  overrides: Readonly<Record<string, ScopePolicyOverride<T>>>,
  baseline: { subscribed: boolean; tier: T },
  expanded: ReadonlySet<string>,
  rowIds: (id: string) => string,
): ResolvedRow<T>[] {
  const rows: ResolvedRow<T>[] = []

  function visit(
    list: readonly ScopePolicyNode<T>[],
    depth: number,
    path: string[],
    parentEffective: { subscribed: boolean; tier: T },
    parentOrigin: { id: string; label: string } | null,
    ancestorVisible: boolean,
  ) {
    for (const node of list) {
      const own = overrides[node.id]
      const hasOwn = own != null && (own.subscribed !== undefined || own.tier !== undefined)
      const effective = {
        subscribed: own?.subscribed ?? parentEffective.subscribed,
        tier: own?.tier ?? parentEffective.tier,
      }
      const label = labelOf(node)
      const nextPath = [...path, label]
      const open = expanded.has(node.id)
      const visible = ancestorVisible && open
      const hasChildren = (node.children?.length ?? 0) > 0
      const descendantIds: string[] = []
      const collect = (children: readonly ScopePolicyNode<T>[]) => {
        for (const child of children) {
          descendantIds.push(rowIds(child.id))
          if (child.children?.length) collect(child.children)
        }
      }
      if (node.children?.length) collect(node.children)
      // The row itself is visible when its ancestors are open; children only when it is open.
      rows.push({
        node,
        depth,
        path: nextPath.join(' / '),
        effective,
        ownOverride: hasOwn ? own : undefined,
        inheritedFrom: hasOwn ? null : parentOrigin,
        visible: ancestorVisible,
        hasChildren,
        descendantIds,
      })
      if (hasChildren) {
        visit(
          node.children!,
          depth + 1,
          nextPath,
          effective,
          hasOwn ? { id: node.id, label } : parentOrigin,
          visible,
        )
      }
    }
  }

  visit(nodes, 0, [], baseline, null, true)
  return rows
}

function collectParentIds<T extends string>(nodes: readonly ScopePolicyNode<T>[], out: string[] = []): string[] {
  for (const node of nodes) {
    if (node.children?.length) {
      out.push(node.id)
      collectParentIds(node.children, out)
    }
  }
  return out
}

function useExpanded(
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

function ChevronIcon() {
  return (
    <svg className="ac-ScopePolicyMatrix-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.25 4.25 10 8l-3.75 3.75" />
    </svg>
  )
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M3.5 7.5A4.5 4.5 0 1 1 5 11.1" />
      <path d="M3.5 4v3.5H7" />
    </svg>
  )
}

function ScopeIcon({ kind }: { kind: string }) {
  const key = kind.toLowerCase()
  return (
    <svg className="ac-ScopePolicyMatrix-kindGlyph" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {key.includes('host') || key.includes('server')
        ? <><rect x="2.5" y="3" width="11" height="4" rx="1.2" /><rect x="2.5" y="9" width="11" height="4" rx="1.2" /><path d="M5 5h.01M5 11h.01" /></>
        : key.includes('session') || key.includes('chat')
          ? <><path d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5A1.5 1.5 0 0 1 11.5 11H7l-3 2.2V11H4.5A1.5 1.5 0 0 1 3 9.5Z" /></>
          : key.includes('workspace') || key.includes('folder') || key.includes('project')
            ? <><path d="M2.5 4.5A1.5 1.5 0 0 1 4 3h2.4l1.3 1.5H12A1.5 1.5 0 0 1 13.5 6v5.5A1.5 1.5 0 0 1 12 13H4a1.5 1.5 0 0 1-1.5-1.5Z" /></>
            : <><circle cx="8" cy="8" r="5" /></>}
    </svg>
  )
}

function SourceLabel<T extends string>({
  row,
  labels,
  compact = false,
}: {
  row: ResolvedRow<T>
  labels: ScopePolicyMatrixLabels
  compact?: boolean
}) {
  if (row.ownOverride) {
    return <Badge tone="info" title={labels.override}>{labels.override}</Badge>
  }
  const origin = row.inheritedFrom ? row.inheritedFrom.label : labels.defaultSource
  if (!compact) {
    return (
      <span className="ac-ScopePolicyMatrix-inheritedText">
        {labels.inherited} {labels.from} {origin}
      </span>
    )
  }
  return (
    <span className="ac-ScopePolicyMatrix-sourceText">
      <Badge variant="outline">{labels.inherited}</Badge>
      <span className="ac-ScopePolicyMatrix-sourceFrom">{labels.from} {origin}</span>
    </span>
  )
}

export function ScopePolicyMatrix<T extends string = string>({
  label,
  scopeNodes,
  tiers,
  defaultPolicy,
  overrides = {},
  onOverrideChange,
  onResetOverride,
  expandedIds,
  defaultExpandedIds,
  onExpandedChange,
  variant = 'detailed',
  filter,
  actions,
  renderIcon,
  renderRowActions,
  labels: labelOverrides,
  emptyState,
  className,
}: ScopePolicyMatrixProps<T>) {
  const id = React.useId()
  const rootRef = React.useRef<HTMLDivElement>(null)
  const containerWidth = useContainerSize(rootRef, variant === 'detailed') ?? 0
  const effectiveVariant = variant === 'detailed' && containerWidth > 0 && containerWidth < 640 ? 'compact' : variant
  const labels = React.useMemo(() => ({ ...defaultLabels, ...labelOverrides }), [labelOverrides])
  const baseline = React.useMemo<{ subscribed: boolean; tier: T }>(() => (
    defaultPolicy ?? { subscribed: false, tier: tiers[0]?.id as T }
  ), [defaultPolicy, tiers])
  const autoIds = React.useMemo(() => collectParentIds(scopeNodes), [scopeNodes])
  const [expanded, changeExpanded] = useExpanded(expandedIds, defaultExpandedIds, autoIds, onExpandedChange)
  const rowIds = React.useCallback((nodeId: string) => `${id}-row-${nodeId}`, [id])
  const rows = React.useMemo(
    () => resolveRows(scopeNodes, overrides, baseline, expanded, rowIds),
    [scopeNodes, overrides, baseline, expanded, rowIds],
  )
  const visibleRows = rows.filter(row => row.visible)
  const tierOptions = React.useMemo(
    () => tiers.map(tier => ({ value: tier.id, label: textOf(tier.label).trim() || tier.id })),
    [tiers],
  )
  const hasActions = renderRowActions !== undefined || onResetOverride !== undefined
  const empty = scopeNodes.length === 0

  function changeSubscribed(row: ResolvedRow<T>, next: boolean) {
    onOverrideChange?.(row.node.id, { ...row.ownOverride, subscribed: next })
  }

  function changeTier(row: ResolvedRow<T>, nextTier: T) {
    const base = row.ownOverride ?? {}
    onOverrideChange?.(row.node.id, {
      ...base,
      subscribed: base.subscribed ?? row.effective.subscribed,
      tier: nextTier,
    })
  }

  function expandButton(row: ResolvedRow<T>, className: string) {
    if (!row.hasChildren) return <span className={className} aria-hidden="true" />
    const open = expanded.has(row.node.id)
    return (
      <button
        type="button"
        className={`${className} ac-ScopePolicyMatrix-expand`}
        aria-expanded={open}
        aria-controls={row.descendantIds.join(' ')}
        aria-label={`${open ? labels.collapse : labels.expand} ${row.path}`}
        onClick={() => changeExpanded(row.node.id, !open)}
      >
        <ChevronIcon />
      </button>
    )
  }

  function resetButton(row: ResolvedRow<T>, compact: boolean) {
    if (!row.ownOverride || !onResetOverride) return null
    const disabled = row.node.disabled === true
    const name = `${labels.resetToInherited}: ${row.path}`
    return compact ? (
      <IconButton
        type="button"
        size="sm"
        variant="ghost"
        icon={<ResetIcon />}
        aria-label={name}
        disabled={disabled}
        onClick={() => onResetOverride(row.node.id)}
      />
    ) : (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ac-ScopePolicyMatrix-resetButton"
        aria-label={name}
        disabled={disabled}
        onClick={() => onResetOverride(row.node.id)}
      >
        {labels.reset}
      </Button>
    )
  }

  const checkboxLabel = (row: ResolvedRow<T>) => `${row.path} · ${labels.subscribe}`
  const tierAriaLabel = (row: ResolvedRow<T>) => `${row.path} · ${labels.tier}`
  const controlsDisabled = (row: ResolvedRow<T>) => row.node.disabled === true || onOverrideChange === undefined

  return (
    <div
      ref={rootRef}
      data-ac="ScopePolicyMatrix"
      data-variant={effectiveVariant}
      className={['ac-ScopePolicyMatrix', className].filter(Boolean).join(' ')}
    >
      {(filter != null || actions != null) && (
        <div className="ac-ScopePolicyMatrix-toolbar">
          {filter != null && <div className="ac-ScopePolicyMatrix-filter">{filter}</div>}
          {actions != null && <div className="ac-ScopePolicyMatrix-actions">{actions}</div>}
        </div>
      )}
      {empty ? (
        <div className="ac-ScopePolicyMatrix-empty">
          {emptyState ?? <EmptyState title={labels.empty} />}
        </div>
      ) : effectiveVariant === 'compact' ? (
        <ul className="ac-ScopePolicyMatrix-list" aria-label={label}>
          <li className="ac-ScopePolicyMatrix-compactItem ac-ScopePolicyMatrix-compactItem--default">
            <div className="ac-ScopePolicyMatrix-compactMain">
              <span className="ac-ScopePolicyMatrix-expandSpacer" aria-hidden="true" />
              <span className="ac-ScopePolicyMatrix-compactLabel">{labels.defaultScope}</span>
            </div>
            <div className="ac-ScopePolicyMatrix-compactControls">
              <Checkbox
                aria-label={`${labels.defaultScope} · ${labels.subscribe}`}
                checked={baseline.subscribed}
                disabled
                label={<span className="ac-ScopePolicyMatrix-checkLabel">{labels.subscribe}</span>}
              />
              <Select
                className="ac-ScopePolicyMatrix-tierSelect"
                size="sm"
                aria-label={`${labels.defaultScope} · ${labels.tier}`}
                value={baseline.tier}
                options={tierOptions}
                disabled
                onChange={() => undefined}
              />
            </div>
          </li>
          {visibleRows.map(row => {
            const disabled = controlsDisabled(row)
            return (
              <li
                key={row.node.id}
                id={rowIds(row.node.id)}
                className="ac-ScopePolicyMatrix-compactItem"
                data-depth={row.depth}
                data-status={row.node.status?.status}
                data-disabled={row.node.disabled || undefined}
                hidden={!row.visible}
              >
                <div
                  className="ac-ScopePolicyMatrix-compactMain"
                  style={{ '--ac-private-scope-depth': row.depth } as React.CSSProperties}
                >
                  {expandButton(row, 'ac-ScopePolicyMatrix-expandSlot')}
                  {renderIcon ? (
                    <span className="ac-ScopePolicyMatrix-kindIcon" aria-hidden="true">{renderIcon(row.node)}</span>
                  ) : (
                    <span className="ac-ScopePolicyMatrix-kindIcon" aria-hidden="true"><ScopeIcon kind={row.node.kind} /></span>
                  )}
                  <span className="ac-ScopePolicyMatrix-compactLabel">{row.node.label}</span>
                  {row.node.status && (
                    <StatusBadge className="ac-ScopePolicyMatrix-statusBadge" status={row.node.status.status} label={row.node.status.label} />
                  )}
                </div>
                <div
                  className="ac-ScopePolicyMatrix-compactMeta"
                  style={{ '--ac-private-scope-depth': row.depth } as React.CSSProperties}
                >
                  {row.node.meta != null && <span className="ac-ScopePolicyMatrix-metaText">{row.node.meta}</span>}
                  <span className="ac-ScopePolicyMatrix-compactSource" title={row.path}>
                    <SourceLabel row={row} labels={labels} />
                  </span>
                </div>
                <div
                  className="ac-ScopePolicyMatrix-compactControls"
                  style={{ '--ac-private-scope-depth': row.depth } as React.CSSProperties}
                >
                  <Checkbox
                    aria-label={checkboxLabel(row)}
                    checked={row.effective.subscribed}
                    disabled={row.node.disabled || !onOverrideChange}
                    onCheckedChange={next => changeSubscribed(row, next)}
                    label={<span className="ac-ScopePolicyMatrix-checkLabel">{labels.subscribe}</span>}
                  />
                  <Select
                    className="ac-ScopePolicyMatrix-tierSelect"
                    size="sm"
                    aria-label={tierAriaLabel(row)}
                    value={row.effective.tier}
                    options={tierOptions}
                    disabled={disabled || !row.effective.subscribed}
                    onChange={event => changeTier(row, event.target.value as T)}
                  />
                  {renderRowActions?.(row.node)}
                  {resetButton(row, true)}
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="ac-ScopePolicyMatrix-tableScroll">
          <table className="ac-ScopePolicyMatrix-table" data-actions={hasActions ? 'true' : 'false'} aria-label={label}>
            <colgroup>
              <col className="ac-ScopePolicyMatrix-colScope" />
              <col className="ac-ScopePolicyMatrix-colSubscribed" />
              <col className="ac-ScopePolicyMatrix-colTier" />
              <col className="ac-ScopePolicyMatrix-colSource" />
              {hasActions && <col className="ac-ScopePolicyMatrix-colActions" />}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="ac-ScopePolicyMatrix-colHeader">{labels.scopeColumn}</th>
                <th scope="col" className="ac-ScopePolicyMatrix-colHeader">{labels.subscribedColumn}</th>
                <th scope="col" className="ac-ScopePolicyMatrix-colHeader">{labels.tierColumn}</th>
                <th scope="col" className="ac-ScopePolicyMatrix-colHeader">{labels.sourceColumn}</th>
                {hasActions && <th scope="col" className="ac-ScopePolicyMatrix-colHeader">{labels.actionsColumn}</th>}
              </tr>
            </thead>
            <tbody>
              <tr className="ac-ScopePolicyMatrix-defaultRow">
                <th scope="row" className="ac-ScopePolicyMatrix-rowHeader">{labels.defaultScope}</th>
                <td className="ac-ScopePolicyMatrix-cell">
                  <Checkbox
                    aria-label={`${labels.defaultScope} · ${labels.subscribe}`}
                    checked={baseline.subscribed}
                    disabled
                  />
                </td>
                <td className="ac-ScopePolicyMatrix-cell">
                  <Select
                    className="ac-ScopePolicyMatrix-tierSelect"
                    size="sm"
                    aria-label={`${labels.defaultScope} · ${labels.tier}`}
                    value={baseline.tier}
                    options={tierOptions}
                    disabled
                    onChange={() => undefined}
                  />
                </td>
                <td className="ac-ScopePolicyMatrix-cell"><span className="ac-ScopePolicyMatrix-sourceMuted">—</span></td>
                {hasActions && <td className="ac-ScopePolicyMatrix-cell" />}
              </tr>
              {rows.map(row => {
                const disabled = controlsDisabled(row)
                return (
                  <tr
                    key={row.node.id}
                    id={rowIds(row.node.id)}
                    className="ac-ScopePolicyMatrix-row"
                    hidden={!row.visible}
                    data-depth={row.depth}
                    data-status={row.node.status?.status}
                    data-disabled={row.node.disabled || undefined}
                  >
                    <th scope="row" className="ac-ScopePolicyMatrix-rowHeader">
                      <div
                        className="ac-ScopePolicyMatrix-scopeCell"
                        style={{ '--ac-private-scope-depth': row.depth } as React.CSSProperties}
                      >
                        {expandButton(row, 'ac-ScopePolicyMatrix-expandSlot')}
                        {renderIcon ? (
                          <span className="ac-ScopePolicyMatrix-kindIcon" aria-hidden="true">{renderIcon(row.node)}</span>
                        ) : (
                          <span className="ac-ScopePolicyMatrix-kindIcon" aria-hidden="true"><ScopeIcon kind={row.node.kind} /></span>
                        )}
                        <span className="ac-ScopePolicyMatrix-scopeText">
                          <span className="ac-ScopePolicyMatrix-scopeLabel">{row.node.label}</span>
                          {(row.node.meta != null || row.node.status != null) && (
                            <span className="ac-ScopePolicyMatrix-scopeSubline">
                              {row.node.status && (
                                <StatusBadge className="ac-ScopePolicyMatrix-statusBadge" status={row.node.status.status} label={row.node.status.label} />
                              )}
                              {row.node.meta != null && (
                                <span className="ac-ScopePolicyMatrix-scopeMeta">{row.node.meta}</span>
                              )}
                            </span>
                          )}
                        </span>
                      </div>
                    </th>
                    <td className="ac-ScopePolicyMatrix-cell">
                      <Checkbox
                        aria-label={checkboxLabel(row)}
                        checked={row.effective.subscribed}
                        disabled={row.node.disabled || !onOverrideChange}
                        onCheckedChange={next => changeSubscribed(row, next)}
                      />
                    </td>
                    <td className="ac-ScopePolicyMatrix-cell">
                      <Select
                        className="ac-ScopePolicyMatrix-tierSelect"
                        size="sm"
                        aria-label={tierAriaLabel(row)}
                        value={row.effective.tier}
                        options={tierOptions}
                        disabled={disabled || !row.effective.subscribed}
                        onChange={event => changeTier(row, event.target.value as T)}
                      />
                    </td>
                    <td className="ac-ScopePolicyMatrix-cell">
                      <span className="ac-ScopePolicyMatrix-source">
                        <SourceLabel row={row} labels={labels} />
                      </span>
                    </td>
                    {hasActions && (
                      <td className="ac-ScopePolicyMatrix-cell">
                        <div className="ac-ScopePolicyMatrix-rowActions">
                          {renderRowActions?.(row.node)}
                          {resetButton(row, false)}
                        </div>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ PolicyResolutionList */

export function formatResolutionTime(at: string | number): string {
  if (typeof at === 'string') return at
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return String(at)
  return `${date.toISOString().slice(11, 19)} UTC`
}

function EventOutcome({ event }: { event: PolicyResolutionEvent }) {
  return (
    <span className="ac-PolicyResolutionList-outcome" data-outcome={event.outcome}>
      <Badge tone={event.outcomeTone ?? 'neutral'}>{event.outcomeLabel}</Badge>
    </span>
  )
}

export function PolicyResolutionList({
  label,
  events,
  emptyState,
  className,
}: PolicyResolutionListProps) {
  return (
    <section
      data-ac="PolicyResolutionList"
      aria-label={label}
      className={['ac-PolicyResolutionList', className].filter(Boolean).join(' ')}
    >
      {events.length === 0 ? (
        <div className="ac-PolicyResolutionList-empty">
          {emptyState ?? <EmptyState title="No recent events" />}
        </div>
      ) : (
        <ol className="ac-PolicyResolutionList-list">
          {events.map(event => (
            <li
              key={event.id}
              className="ac-PolicyResolutionList-item"
              data-outcome={event.outcome}
              data-scope={event.scopeId}
            >
              <div className="ac-PolicyResolutionList-top">
                <EventOutcome event={event} />
                <span className="ac-PolicyResolutionList-kind">{event.eventKind}</span>
                <span className="ac-PolicyResolutionList-scopePath">{event.scopePath}</span>
                <time
                  className="ac-PolicyResolutionList-time"
                  dateTime={typeof event.at === 'number' ? new Date(event.at).toISOString() : event.at}
                >
                  {formatResolutionTime(event.at)}
                </time>
              </div>
              {event.summary != null && (
                <div className="ac-PolicyResolutionList-summary">{event.summary}</div>
              )}
              {(event.matchedRule != null || event.detail != null) && (
                <div className="ac-PolicyResolutionList-meta">
                  {event.matchedRule != null && (
                    <span className="ac-PolicyResolutionList-rule">
                      <span className="ac-PolicyResolutionList-ruleLabel">Matched</span>
                      {event.matchedRule}
                    </span>
                  )}
                  {event.detail != null && (
                    <span className="ac-PolicyResolutionList-detail">{event.detail}</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
