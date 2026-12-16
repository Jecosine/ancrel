import * as React from 'react'
import { Stack } from '@ancrel/ui'
import { revealCurrent } from '../reveal.js'
import type {
  NavTreeCountVisibility,
  NavTreeGroupNode,
  NavTreeLeafNode,
  NavTreeLinkProps,
  NavTreeNode,
  NavTreeProps,
} from './types.js'

function isGroupNode(node: NavTreeNode): node is NavTreeGroupNode {
  return Array.isArray(node.children)
}

function isLeafActive(node: NavTreeLeafNode, activeId?: string | null): boolean {
  if (node.active !== undefined) return node.active
  if (activeId == null) return false
  return node.id === activeId || (node.href !== undefined && node.href === activeId)
}

function containsActive(nodes: readonly NavTreeNode[], activeId?: string | null): boolean {
  return nodes.some(node => isGroupNode(node) ? containsActive(node.children, activeId) : isLeafActive(node, activeId))
}

function ChevronIcon() {
  return (
    <svg className="ac-NavTree-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M6.25 4.25L10 8L6.25 11.75" />
    </svg>
  )
}

interface BranchListProps {
  nodes: readonly NavTreeNode[]
  depth: number
  activeBranch: boolean
  activeId?: string | null
  countVisibility: NavTreeCountVisibility
  isGroupOpen(node: NavTreeGroupNode): boolean
  onToggleGroup(node: NavTreeGroupNode, nextOpen: boolean): void
  onSelect?(id: string, event: React.MouseEvent<HTMLElement>): void
  renderLink?(props: NavTreeLinkProps, node: NavTreeLeafNode): React.ReactElement
}

function BranchList({
  nodes,
  depth,
  activeBranch,
  activeId,
  countVisibility,
  isGroupOpen,
  onToggleGroup,
  onSelect,
  renderLink,
}: BranchListProps) {
  const listClass = depth === 0
    ? 'ac-NavTree-list'
    : activeBranch
      ? 'ac-NavTree-sub ac-NavTree-sub--activeBranch'
      : 'ac-NavTree-sub'

  return (
    <Stack as="ul" gap="none" className={listClass}>
      {nodes.map(node => {
        if (isGroupNode(node)) {
          const open = isGroupOpen(node)
          const hasActive = containsActive(node.children, activeId)
          const showCount = countVisibility !== 'never' && node.count !== undefined
          const itemClass = depth === 0 ? 'ac-NavTree-item ac-NavTree-rootGroup' : 'ac-NavTree-item'
          return (
            <li key={node.id} className={itemClass}>
              <details className="ac-NavTree-details" open={open}>
                <summary
                  className="ac-NavTree-trigger"
                  data-count={showCount ? String(node.count) : undefined}
                  data-count-visibility={showCount ? countVisibility : undefined}
                  onClick={event => {
                    event.preventDefault()
                    onToggleGroup(node, !open)
                  }}
                >
                  <ChevronIcon />
                  {node.icon != null && <span className="ac-NavTree-leadIcon" aria-hidden="true">{node.icon}</span>}
                  <span className="ac-NavTree-label">{node.label}</span>
                </summary>
                <BranchList
                  nodes={node.children}
                  depth={depth + 1}
                  activeBranch={hasActive}
                  activeId={activeId}
                  countVisibility={countVisibility}
                  isGroupOpen={isGroupOpen}
                  onToggleGroup={onToggleGroup}
                  onSelect={onSelect}
                  renderLink={renderLink}
                />
              </details>
            </li>
          )
        }

        const active = isLeafActive(node, activeId)
        const withIcon = node.icon != null
        const linkClass = withIcon ? 'ac-NavTree-link ac-NavTree-link--withIcon' : 'ac-NavTree-link'
        const content = (
          <>
            {withIcon && <span className="ac-NavTree-leadIcon" aria-hidden="true">{node.icon}</span>}
            <span className="ac-NavTree-label">{node.label}</span>
          </>
        )
        const itemClass = active ? 'ac-NavTree-item ac-NavTree-item--active' : 'ac-NavTree-item'

        if (node.href && !node.disabled) {
          const linkProps: NavTreeLinkProps = {
            href: node.href,
            className: linkClass,
            'aria-current': active ? 'page' : undefined,
            onClick: onSelect ? event => onSelect(node.id, event) : undefined,
            children: content,
          }
          return (
            <li key={node.id} className={itemClass}>
              {renderLink ? renderLink(linkProps, node) : <a {...linkProps} />}
            </li>
          )
        }

        return (
          <li key={node.id} className={itemClass}>
            <button
              type="button"
              className={linkClass}
              disabled={node.disabled}
              aria-current={active ? 'page' : undefined}
              onClick={event => {
                if (!node.disabled) onSelect?.(node.id, event)
              }}
            >
              {content}
            </button>
          </li>
        )
      })}
    </Stack>
  )
}

export const NavTree = React.forwardRef<HTMLElement, NavTreeProps>(function NavTree(
  {
    'aria-label': ariaLabel,
    heading,
    nodes,
    activeId,
    revealActive,
    expandedIds,
    defaultExpandedIds,
    onExpandedChange,
    onSelect,
    countVisibility = 'collapsed',
    renderLink,
    className,
  },
  ref,
) {
  const container = React.useRef<HTMLElement>(null)
  React.useImperativeHandle(ref, () => container.current!, [ariaLabel])
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({})
  const expandedSet = React.useMemo(
    () => (expandedIds ? new Set(expandedIds) : undefined),
    [expandedIds],
  )
  const [defaultSet] = React.useState(() => new Set(defaultExpandedIds))

  const prevActiveRef = React.useRef(activeId)
  React.useEffect(() => {
    if (prevActiveRef.current === activeId) return
    prevActiveRef.current = activeId
    if (activeId == null) return
    setOverrides(prev => {
      let changed = false
      const next = { ...prev }
      const visit = (items: readonly NavTreeNode[]) => {
        for (const item of items) {
          if (isGroupNode(item)) {
            if (containsActive(item.children, activeId) && next[item.id] === false) {
              delete next[item.id]
              changed = true
            }
            visit(item.children)
          }
        }
      }
      visit(nodes)
      return changed ? next : prev
    })
  }, [activeId, nodes])

  function isGroupOpen(node: NavTreeGroupNode): boolean {
    if (expandedSet !== undefined) return expandedSet.has(node.id)
    if (node.open !== undefined) return node.open
    if (Object.prototype.hasOwnProperty.call(overrides, node.id)) return overrides[node.id]!
    return Boolean(defaultSet.has(node.id) || node.defaultOpen || containsActive(node.children, activeId))
  }

  function handleToggleGroup(node: NavTreeGroupNode, nextOpen: boolean) {
    if (node.open === undefined && expandedSet === undefined) {
      setOverrides(prev => ({ ...prev, [node.id]: nextOpen }))
    }
    onExpandedChange?.(node.id, nextOpen)
  }

  React.useEffect(() => {
    if (revealActive && container.current) revealCurrent(container.current)
  }, [revealActive, activeId, nodes, expandedIds, overrides])

  const classes = ['ac-NavTree', className].filter(Boolean).join(' ')
  const body = (
    <>
      {heading != null && <p className="ac-NavTree-eyebrow">{heading}</p>}
      <BranchList
        nodes={nodes}
        depth={0}
        activeBranch={false}
        activeId={activeId}
        countVisibility={countVisibility}
        isGroupOpen={isGroupOpen}
        onToggleGroup={handleToggleGroup}
        onSelect={onSelect}
        renderLink={renderLink}
      />
    </>
  )

  if (ariaLabel && ariaLabel.trim().length > 0) {
    return (
      <nav ref={container} data-ac="NavTree" className={classes} aria-label={ariaLabel}>
        {body}
      </nav>
    )
  }

  return (
    <div ref={container as React.Ref<HTMLDivElement>} data-ac="NavTree" className={classes}>
      {body}
    </div>
  )
})

NavTree.displayName = 'NavTree'
