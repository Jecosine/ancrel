'use client'

import { ArrowUp, Minus, Plus, Scan, X } from '@ancrel/icons'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import {
  buildCrossLaneJumpPills,
  buildDynamicSubDagMap,
  classifyBundledSocketState,
  classifyEdgeSemanticState,
  computeIntrinsicCanvasSize,
  computeStageFocusState,
  computeStageSubColumns,
  computeZoomScrollOffset,
  DEFAULT_BASE_GAP,
  DEFAULT_COLLAPSIBLE_KINDS,
  getExitTargetIds,
  isCollapsibleGateKind,
  resolveSubChildEffectiveExits,
  routeEdges,
  sortNodesInColumnTopologically,
  type DynamicSubDag,
  type EdgeSemanticState,
  type FlowLane,
  type FlowNode,
  type FlowStage,
  type FlowStatus,
  type FrameObstacle,
  type JumpPillInfo,
  type RoutedEdge,
  type RoutingEdgeInput,
  type RoutingNodeInput,
  type WireStyle,
} from '../core/index.js'

export interface FlowInspectorContext<TMeta = unknown> {
  node: FlowNode<TMeta>
  parentNode: FlowNode<TMeta> | null
  close: () => void
  onSelectExit?: (node: FlowNode<TMeta>, exitKey: string | null) => void
  hasSubDag: boolean
  isSubDagExpanded: boolean
  toggleSubDag: (nodeId: string) => void
}

export interface StageFlowCanvasProps<TMeta = unknown> {
  nodes: FlowNode<TMeta>[]
  stages?: FlowStage[]
  lanes?: FlowLane[]
  wireStyle?: WireStyle
  defaultWireStyle?: WireStyle
  onWireStyleChange?: (wireStyle: WireStyle) => void
  viewMode?: 'narrowed' | 'full'
  defaultViewMode?: 'narrowed' | 'full'
  onViewModeChange?: (viewMode: 'narrowed' | 'full') => void
  scopeLane?: string
  defaultScopeLane?: string
  onScopeLaneChange?: (laneId: string) => void
  expandedStageIds?: number[]
  defaultExpandedStageIds?: number[]
  onStageExpandChange?: (expandedStageIds: number[]) => void
  expandedSubDagIds?: string[]
  defaultExpandedSubDagIds?: string[]
  onSubDagExpandChange?: (expandedSubDagIds: string[]) => void
  selectedNodeId?: string | null
  defaultSelectedNodeId?: string | null
  onSelectNode?: (nodeId: string | null, node: FlowNode<TMeta> | null) => void
  onSelectExit?: (node: FlowNode<TMeta>, exitKey: string | null) => void
  collapsibleKinds?: readonly string[]
  defaultCollapsedGates?: string[]
  showToolbar?: boolean
  showLaneBar?: boolean
  showLegend?: boolean
  showInspector?: boolean
  fitOnMount?: boolean
  minZoom?: number
  maxZoom?: number
  height?: number | string
  statusLabels?: Partial<Record<FlowStatus | 'excluded', string>>
  kindLabels?: Record<string, string>
  edgeStateLabels?: Partial<Record<EdgeSemanticState, string>>
  ariaLabel?: string
  className?: string
  style?: CSSProperties
  renderCardHeaderActions?: (node: FlowNode<TMeta>) => ReactNode
  renderCardFooter?: (node: FlowNode<TMeta>) => ReactNode
  renderCardBadge?: (node: FlowNode<TMeta>) => ReactNode
  renderInspector?: (context: FlowInspectorContext<TMeta>) => ReactNode
}

const DEFAULT_STATUS_LABELS: Record<FlowStatus | 'excluded', string> = {
  done: 'Done',
  active: 'Active',
  planned: 'Planned',
  archived: 'Archived',
  excluded: 'Excluded',
}

const DEFAULT_KIND_LABELS: Record<string, string> = {
  prerequisite: 'Prerequisite',
  gate: 'Gate',
  checkpoint: 'Checkpoint',
  task: 'Task',
  handoff: 'Handoff',
  deliverable: 'Deliverable',
}

const DEFAULT_EDGE_LABELS: Record<EdgeSemanticState, string> = {
  decided: 'Decided',
  planned: 'Planned',
  unselected: 'Unselected fork',
  excluded: 'Excluded',
}

function getEffectiveNarrowed<TMeta>(node: FlowNode<TMeta>): 'surviving' | 'excluded' | 'archived' {
  if (node.narrowedState) return node.narrowedState
  return node.status === 'archived' ? 'archived' : 'surviving'
}

function readShellBorderSize(el: HTMLElement | null): { x: number; y: number } {
  if (!el || typeof window === 'undefined') return { x: 0, y: 0 }
  const cs = window.getComputedStyle(el)
  const left = parseFloat(cs.borderLeftWidth) || 0
  const right = parseFloat(cs.borderRightWidth) || 0
  const top = parseFloat(cs.borderTopWidth) || 0
  const bottom = parseFloat(cs.borderBottomWidth) || 0
  return { x: left + right, y: top + bottom }
}

export function StageFlowCanvas<TMeta = unknown>({
  nodes,
  stages,
  lanes,
  wireStyle: wireStyleProp,
  defaultWireStyle = 'orthogonal',
  onWireStyleChange,
  viewMode: viewModeProp,
  defaultViewMode = 'narrowed',
  onViewModeChange,
  scopeLane: scopeLaneProp,
  defaultScopeLane = 'all',
  onScopeLaneChange,
  expandedStageIds: expandedStageIdsProp,
  defaultExpandedStageIds = [],
  onStageExpandChange,
  expandedSubDagIds: expandedSubDagIdsProp,
  defaultExpandedSubDagIds = [],
  onSubDagExpandChange,
  selectedNodeId: selectedNodeIdProp,
  defaultSelectedNodeId = null,
  onSelectNode,
  onSelectExit,
  collapsibleKinds = DEFAULT_COLLAPSIBLE_KINDS,
  defaultCollapsedGates = [],
  showToolbar = true,
  showLaneBar,
  showLegend = true,
  showInspector = true,
  fitOnMount = true,
  minZoom = 0.35,
  maxZoom = 2,
  height = 560,
  statusLabels,
  kindLabels,
  edgeStateLabels,
  ariaLabel = 'Stage-based flow diagram',
  className,
  style,
  renderCardHeaderActions,
  renderCardFooter,
  renderCardBadge,
  renderInspector,
}: StageFlowCanvasProps<TMeta>) {
  const [innerWireStyle, setInnerWireStyle] = useState<WireStyle>(defaultWireStyle)
  const [innerViewMode, setInnerViewMode] = useState<'narrowed' | 'full'>(defaultViewMode)
  const [innerScopeLane, setInnerScopeLane] = useState<string>(defaultScopeLane)
  const [innerExpandedStageIds, setInnerExpandedStageIds] = useState<number[]>(defaultExpandedStageIds)
  const [innerExpandedSubDagIds, setInnerExpandedSubDagIds] = useState<string[]>(defaultExpandedSubDagIds)
  const [innerSelectedNodeId, setInnerSelectedNodeId] = useState<string | null>(defaultSelectedNodeId)
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(Boolean(defaultSelectedNodeId))
  const [collapsedGates, setCollapsedGates] = useState<Record<string, boolean>>(() => {
    const rec: Record<string, boolean> = {}
    for (const id of defaultCollapsedGates) rec[id] = true
    return rec
  })
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>({})

  const wireStyle = wireStyleProp ?? innerWireStyle
  const viewMode = viewModeProp ?? innerViewMode
  const scopeLane = scopeLaneProp ?? innerScopeLane
  const expandedStageIds = expandedStageIdsProp ?? innerExpandedStageIds
  const expandedSubDagIds = expandedSubDagIdsProp ?? innerExpandedSubDagIds
  const selectedNodeId = selectedNodeIdProp !== undefined ? selectedNodeIdProp : innerSelectedNodeId

  const setWireStyle = useCallback(
    (next: WireStyle) => {
      if (wireStyleProp === undefined) setInnerWireStyle(next)
      onWireStyleChange?.(next)
    },
    [wireStyleProp, onWireStyleChange],
  )

  const setViewMode = useCallback(
    (next: 'narrowed' | 'full') => {
      if (viewModeProp === undefined) setInnerViewMode(next)
      onViewModeChange?.(next)
    },
    [viewModeProp, onViewModeChange],
  )

  const setScopeLane = useCallback(
    (next: string) => {
      if (scopeLaneProp === undefined) setInnerScopeLane(next)
      onScopeLaneChange?.(next)
    },
    [scopeLaneProp, onScopeLaneChange],
  )

  const setExpandedStageIds = useCallback(
    (updater: (prev: number[]) => number[]) => {
      const next = updater(expandedStageIds)
      if (expandedStageIdsProp === undefined) setInnerExpandedStageIds(next)
      onStageExpandChange?.(next)
    },
    [expandedStageIds, expandedStageIdsProp, onStageExpandChange],
  )

  const setExpandedSubDagIds = useCallback(
    (updater: (prev: string[]) => string[]) => {
      const next = updater(expandedSubDagIds)
      if (expandedSubDagIdsProp === undefined) setInnerExpandedSubDagIds(next)
      onSubDagExpandChange?.(next)
    },
    [expandedSubDagIds, expandedSubDagIdsProp, onSubDagExpandChange],
  )

  const setSelectedNodeId = useCallback(
    (nextId: string | null) => {
      if (selectedNodeIdProp === undefined) setInnerSelectedNodeId(nextId)
      const found = nextId ? nodes.find((n) => n.id === nextId) ?? null : null
      onSelectNode?.(nextId, found)
    },
    [selectedNodeIdProp, nodes, onSelectNode],
  )

  const resolvedStatusLabels = useMemo(
    () => ({ ...DEFAULT_STATUS_LABELS, ...statusLabels }),
    [statusLabels],
  )
  const resolvedKindLabels = useMemo(
    () => ({ ...DEFAULT_KIND_LABELS, ...kindLabels }),
    [kindLabels],
  )
  const resolvedEdgeLabels = useMemo(
    () => ({ ...DEFAULT_EDGE_LABELS, ...edgeStateLabels }),
    [edgeStateLabels],
  )

  const [zoom, setZoom] = useState<number>(1)
  const [isPanning, setIsPanning] = useState<boolean>(false)
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [hoveredEdgeKey, setHoveredEdgeKey] = useState<string | null>(null)
  const [hoveredExit, setHoveredExit] = useState<{ nodeId: string; exitKey: string } | null>(null)

  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const pendingScrollRef = useRef<{ left: number; top: number } | null>(null)
  const pendingFitRef = useRef(false)
  const layoutDirtyRef = useRef(false)
  const fitRafRef = useRef<number | null>(null)
  const hasAutoFittedRef = useRef(false)
  const hasManualZoomRef = useRef(false)

  const shellRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const gridRef = useRef<HTMLDivElement | null>(null)
  const canvasScrollRef = useRef<HTMLDivElement | null>(null)
  const nodeRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const headerRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const exitRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const lastRoutedExtentRef = useRef({
    rightMarginNeeded: 0,
    bottomMarginNeeded: 0,
    maxX: 0,
    maxY: 0,
  })

  const [routedEdges, setRoutedEdges] = useState<RoutedEdge[]>([])
  const [outputSockets, setOutputSockets] = useState<
    Array<{
      key: string
      nodeId: string
      exitKey: string
      x: number
      y: number
      semanticState: EdgeSemanticState
      connected: boolean
    }>
  >([])
  const [columnGaps, setColumnGaps] = useState<number[]>([])
  const [topPadExtra, setTopPadExtra] = useState<number>(0)
  const [rightPadExtra, setRightPadExtra] = useState<number>(0)
  const [bottomPadExtra, setBottomPadExtra] = useState<number>(0)
  const [svgSize, setSvgSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 })
  const [canvasNaturalSize, setCanvasNaturalSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  })
  const [shellBorder, setShellBorder] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [resizeTick, setResizeTick] = useState(0)
  const gapRefineCountRef = useRef(0)
  const topPadRefineRef = useRef(0)

  const expandedStageSet = useMemo(() => new Set(expandedStageIds), [expandedStageIds])
  const expandedSubDagSet = useMemo(() => new Set(expandedSubDagIds), [expandedSubDagIds])

  const subDagInfo = useMemo(() => buildDynamicSubDagMap(nodes, viewMode), [nodes, viewMode])
  const { subDagByParent, subNodeToParent, macroNodes } = subDagInfo

  const derivedLanes = useMemo<FlowLane[]>(() => {
    if (lanes && lanes.length > 0) {
      return [...lanes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    }
    const seen: string[] = []
    for (const n of nodes) {
      if (!seen.includes(n.lane)) seen.push(n.lane)
    }
    return seen.map((id, idx) => ({ id, label: id, order: idx }))
  }, [lanes, nodes])

  const laneOrderMap = useMemo(() => {
    const map = new Map<string, number>()
    derivedLanes.forEach((l, idx) => map.set(l.id, l.order ?? idx))
    return map
  }, [derivedLanes])

  const stageMetaByIndex = useMemo(() => {
    const map = new Map<number, FlowStage>()
    for (const s of stages ?? []) map.set(s.index, s)
    return map
  }, [stages])

  const sharedStages = useMemo(() => {
    const byStage = new Map<number, FlowNode<TMeta>[]>()
    for (const n of macroNodes) {
      if (viewMode === 'narrowed' && n.status === 'archived') continue
      const arr = byStage.get(n.stage) ?? []
      arr.push(n)
      byStage.set(n.stage, arr)
    }
    const indices = Array.from(byStage.keys()).sort((a, b) => a - b)
    return indices.map((stageIndex) => {
      const stageNodes = sortNodesInColumnTopologically(byStage.get(stageIndex)!, laneOrderMap)
      const meta = stageMetaByIndex.get(stageIndex)
      return {
        stageIndex,
        label: meta?.label ?? `Stage ${stageIndex}`,
        description: meta?.description,
        scope: meta?.scope,
        scopeTone: meta?.scopeTone ?? 'default',
        nodes: stageNodes,
      }
    })
  }, [macroNodes, viewMode, laneOrderMap, stageMetaByIndex])

  const focusState = useMemo(
    () =>
      computeStageFocusState({
        stages: sharedStages.map((s) => ({
          stageIndex: s.stageIndex,
          nodes: s.nodes.map((n) => ({ narrowedState: getEffectiveNarrowed(n) })),
        })),
        expandedStageIds,
        viewMode,
      }),
    [sharedStages, expandedStageIds, viewMode],
  )

  const hasAnyHorizontalFocus = focusState.hasPartialStageFocus || expandedSubDagIds.length > 0

  const toggleSubDag = useCallback(
    (nodeId: string) => {
      // Strictly decoupled: only toggles this single node's in-place sub-DAG.
      setExpandedSubDagIds((prev) =>
        prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId],
      )
      layoutDirtyRef.current = true
      gapRefineCountRef.current = 0
      topPadRefineRef.current = 0
      setResizeTick((t) => t + 1)
    },
    [setExpandedSubDagIds],
  )

  const toggleStage = useCallback(
    (stageIndex: number, multiSelect = false) => {
      // Strictly decoupled: only toggles stage-level horizontal expansion.
      setExpandedStageIds((prev) => {
        const exists = prev.includes(stageIndex)
        if (multiSelect) {
          return exists ? prev.filter((id) => id !== stageIndex) : [...prev, stageIndex]
        }
        return exists && prev.length === 1 ? [] : [stageIndex]
      })
      layoutDirtyRef.current = true
      gapRefineCountRef.current = 0
      topPadRefineRef.current = 0
      setResizeTick((t) => t + 1)
    },
    [setExpandedStageIds],
  )

  const toggleAllStages = useCallback(() => {
    setExpandedStageIds((prev) => {
      const allIds = sharedStages.map((s) => s.stageIndex)
      const everyOpen = allIds.length > 0 && allIds.every((id) => prev.includes(id))
      return everyOpen ? [] : allIds
    })
    layoutDirtyRef.current = true
    gapRefineCountRef.current = 0
    topPadRefineRef.current = 0
    setResizeTick((t) => t + 1)
  }, [sharedStages, setExpandedStageIds])

  const collapseAllExpansions = useCallback(() => {
    setExpandedStageIds(() => [])
    setExpandedSubDagIds(() => [])
    setColumnGaps([])
    setTopPadExtra(0)
    setRightPadExtra(0)
    setBottomPadExtra(0)
    setSvgSize({ width: 0, height: 0 })
    setCanvasNaturalSize({ width: 0, height: 0 })
    lastRoutedExtentRef.current = {
      rightMarginNeeded: 0,
      bottomMarginNeeded: 0,
      maxX: 0,
      maxY: 0,
    }
    layoutDirtyRef.current = true
    gapRefineCountRef.current = 0
    topPadRefineRef.current = 0
    setResizeTick((t) => t + 1)
  }, [setExpandedStageIds, setExpandedSubDagIds])

  const toggleSingleGate = useCallback((nodeId: string) => {
    setCollapsedGates((prev) => {
      const next = { ...prev, [nodeId]: !prev[nodeId] }
      if (!next[nodeId]) delete next[nodeId]
      return next
    })
    gapRefineCountRef.current = 0
    topPadRefineRef.current = 0
    setResizeTick((t) => t + 1)
  }, [])

  const gateNodeIds = useMemo(
    () =>
      macroNodes
        .filter((n) => isCollapsibleGateKind(n.kind, collapsibleKinds))
        .map((n) => n.id),
    [macroNodes, collapsibleKinds],
  )

  const allGatesCollapsed =
    gateNodeIds.length > 0 && gateNodeIds.every((id) => Boolean(collapsedGates[id]))

  const toggleAllGates = useCallback(() => {
    setCollapsedGates(() => {
      if (allGatesCollapsed) return {}
      const next: Record<string, boolean> = {}
      for (const id of gateNodeIds) next[id] = true
      return next
    })
    gapRefineCountRef.current = 0
    topPadRefineRef.current = 0
    setResizeTick((t) => t + 1)
  }, [allGatesCollapsed, gateNodeIds])

  // Scoped Escape key closes open in-place sub-DAGs only when focus is outside inputs/dialogs.
  useEffect(() => {
    if (expandedSubDagIds.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const target = e.target instanceof Element ? e.target : null
      if (target && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) {
        return
      }
      if (document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) {
        return
      }
      setExpandedSubDagIds(() => [])
      layoutDirtyRef.current = true
      gapRefineCountRef.current = 0
      topPadRefineRef.current = 0
      setResizeTick((t) => t + 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expandedSubDagIds.length, setExpandedSubDagIds])

  const stats = useMemo(() => {
    let surviving = 0
    let excluded = 0
    for (const n of macroNodes) {
      const ns = getEffectiveNarrowed(n)
      if (ns === 'surviving') surviving += 1
      else if (ns === 'excluded') excluded += 1
    }
    return { total: macroNodes.length, surviving, excluded }
  }, [macroNodes])

  const nodeStageById = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of nodes) {
      const pid = subNodeToParent.get(n.id)
      if (pid) {
        const parent = nodes.find((p) => p.id === pid)
        map.set(n.id, parent?.stage ?? n.stage)
      } else {
        map.set(n.id, n.stage)
      }
    }
    return map
  }, [nodes, subNodeToParent])

  const jumpPillsByNode = useMemo(() => {
    const map = new Map<string, JumpPillInfo[]>()
    const addPill = (p: JumpPillInfo) => {
      const arr = map.get(p.nodeId) ?? []
      if (!arr.some((x) => x.edgeKey === p.edgeKey && x.direction === p.direction)) {
        arr.push(p)
        map.set(p.nodeId, arr)
      }
    }
    const normalized = macroNodes.map((n) => ({
      id: n.id,
      lane: n.lane,
      stage: n.stage,
      title: n.title,
      narrowedState: getEffectiveNarrowed(n),
      exits: n.exits,
    }))
    if (scopeLane !== 'all') {
      for (const p of buildCrossLaneJumpPills(normalized, scopeLane, viewMode)) addPill(p)
    }
    const byId = new Map(normalized.map((n) => [n.id, n]))
    for (const n of normalized) {
      if (viewMode === 'narrowed' && n.narrowedState !== 'surviving') continue
      const srcCollapsed = Boolean(collapsedLanes[n.lane])
      for (const ex of n.exits) {
        for (const tid of getExitTargetIds(ex)) {
          const t = byId.get(tid)
          if (!t) continue
          if (viewMode === 'narrowed' && t.narrowedState !== 'surviving') continue
          const dstCollapsed = Boolean(collapsedLanes[t.lane])
          if (!srcCollapsed && dstCollapsed) {
            addPill({
              edgeKey: `${n.id}:${ex.key}:${t.id}`,
              direction: 'out',
              nodeId: n.id,
              exitKey: ex.key,
              otherNodeId: t.id,
              otherLane: t.lane,
              otherStage: t.stage,
              otherTitle: t.title,
              label: `→ ${t.lane} · Stage ${t.stage}`,
            })
          } else if (srcCollapsed && !dstCollapsed) {
            addPill({
              edgeKey: `${n.id}:${ex.key}:${t.id}`,
              direction: 'in',
              nodeId: t.id,
              exitKey: ex.key,
              otherNodeId: n.id,
              otherLane: n.lane,
              otherStage: n.stage,
              otherTitle: n.title,
              label: `← ${n.lane} · Stage ${n.stage}`,
            })
          }
        }
      }
    }
    return map
  }, [macroNodes, scopeLane, viewMode, collapsedLanes])

  const selectedNode = useMemo(
    () => (selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [nodes, selectedNodeId],
  )

  const selectedParentNode = useMemo(() => {
    if (!selectedNode) return null
    const pid = subNodeToParent.get(selectedNode.id)
    return pid ? nodes.find((n) => n.id === pid) ?? null : null
  }, [nodes, selectedNode, subNodeToParent])

  useEffect(() => {
    return () => {
      if (fitRafRef.current !== null) {
        window.cancelAnimationFrame(fitRafRef.current)
        fitRafRef.current = null
      }
    }
  }, [])

  const applyFitToDimensions = useCallback(
    (natW: number, natH: number) => {
      const scroller = canvasScrollRef.current
      if (!scroller || natW <= 0 || natH <= 0) return
      const border = readShellBorderSize(shellRef.current)
      const availW = Math.max(160, scroller.clientWidth - 36)
      const availH = Math.max(160, scroller.clientHeight - 36)
      const fit = Math.min(availW / (natW + border.x), availH / (natH + border.y), 1)
      const nextZoom = Math.max(minZoom, Math.min(1, Math.round(fit * 100) / 100))
      setZoom(nextZoom)
      scroller.scrollLeft = 0
      scroller.scrollTop = 0
      if (fitRafRef.current !== null) {
        window.cancelAnimationFrame(fitRafRef.current)
      }
      fitRafRef.current = window.requestAnimationFrame(() => {
        fitRafRef.current = null
        if (canvasScrollRef.current) {
          canvasScrollRef.current.scrollLeft = 0
          canvasScrollRef.current.scrollTop = 0
        }
      })
    },
    [minZoom],
  )

  const handleFitGraph = useCallback(() => {
    const scroller = canvasScrollRef.current
    const gridEl = gridRef.current
    if (!scroller || !gridEl) return
    if (layoutDirtyRef.current) {
      pendingFitRef.current = true
      setResizeTick((t) => t + 1)
      return
    }
    const measured = computeIntrinsicCanvasSize({
      gridWidth: gridEl.offsetWidth,
      gridHeight: gridEl.offsetHeight,
      topPadExtra,
      rightMarginNeeded: lastRoutedExtentRef.current.rightMarginNeeded,
      bottomMarginNeeded: lastRoutedExtentRef.current.bottomMarginNeeded,
      boundsMaxX: lastRoutedExtentRef.current.maxX,
      boundsMaxY: lastRoutedExtentRef.current.maxY,
    })
    const natW = Math.max(measured.width, 1)
    const natH = Math.max(measured.height, 1)
    applyFitToDimensions(natW, natH)
  }, [applyFitToDimensions, topPadExtra])

  useEffect(() => {
    if (!fitOnMount || hasAutoFittedRef.current || hasManualZoomRef.current) return
    if (sharedStages.length === 0 || canvasNaturalSize.width <= 0) return
    const timer = window.setTimeout(() => {
      if (hasAutoFittedRef.current || hasManualZoomRef.current) return
      handleFitGraph()
      hasAutoFittedRef.current = true
    }, 60)
    return () => window.clearTimeout(timer)
  }, [fitOnMount, sharedStages.length, canvasNaturalSize.width, canvasNaturalSize.height, handleFitGraph])

  useEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    const gridEl = gridRef.current
    const scrollerEl = canvasScrollRef.current
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
    if (ro) {
      if (gridEl) ro.observe(gridEl)
      if (scrollerEl) ro.observe(scrollerEl)
    }
    return () => {
      window.removeEventListener('resize', onResize)
      ro?.disconnect()
    }
  }, [sharedStages.length])

  useEffect(() => {
    gapRefineCountRef.current = 0
    topPadRefineRef.current = 0
  }, [nodes, viewMode, collapsedLanes, collapsedGates, expandedStageIds, expandedSubDagIds])

  useLayoutEffect(() => {
    const pending = pendingScrollRef.current
    const scroller = canvasScrollRef.current
    if (pending && scroller) {
      scroller.scrollLeft = pending.left
      scroller.scrollTop = pending.top
      pendingScrollRef.current = null
    }
  }, [zoom])

  // Native { passive: false } Cmd/Ctrl+wheel zoom + middle-mouse & empty-canvas drag panning.
  useEffect(() => {
    const scroller = canvasScrollRef.current
    if (!scroller) return

    const onWheel = (e: WheelEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      e.stopPropagation()
      const prevZoom = zoomRef.current
      const rawDelta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY
      const clampedDelta = Math.max(-180, Math.min(180, rawDelta))
      const factor = Math.exp(-clampedDelta * 0.0024)
      const nextZoom = Math.max(minZoom, Math.min(maxZoom, Math.round(prevZoom * factor * 1000) / 1000))
      if (Math.abs(nextZoom - prevZoom) < 0.0005) return

      const rect = scroller.getBoundingClientRect()
      const cs = window.getComputedStyle(scroller)
      const paddingLeft = parseFloat(cs.paddingLeft) || 0
      const paddingTop = parseFloat(cs.paddingTop) || 0
      const pointerX = e.clientX - rect.left - (scroller.clientLeft || 0)
      const pointerY = e.clientY - rect.top - (scroller.clientTop || 0)
      pendingScrollRef.current = computeZoomScrollOffset({
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
        pointerX,
        pointerY,
        paddingLeft,
        paddingTop,
        prevZoom,
        nextZoom,
      })
      hasManualZoomRef.current = true
      setZoom(nextZoom)
    }

    let panState: {
      startX: number
      startY: number
      scrollLeft: number
      scrollTop: number
      button: number
      moved: boolean
    } | null = null

    const endPan = () => {
      if (!panState) return
      const didMove = panState.moved
      const btn = panState.button
      panState = null
      setIsPanning(false)
      if (didMove && btn === 0) {
        const suppressClick = (ev: MouseEvent) => {
          ev.stopPropagation()
          ev.preventDefault()
        }
        window.addEventListener('click', suppressClick, { capture: true, once: true })
        window.setTimeout(() => {
          window.removeEventListener('click', suppressClick, { capture: true })
        }, 0)
      }
    }

    const onMouseMove = (e: MouseEvent) => {
      if (!panState) return
      const dx = e.clientX - panState.startX
      const dy = e.clientY - panState.startY
      if (!panState.moved && Math.hypot(dx, dy) > 2) {
        panState.moved = true
        setIsPanning(true)
      }
      if (panState.moved || panState.button === 1) {
        e.preventDefault()
        scroller.scrollLeft = panState.scrollLeft - dx
        scroller.scrollTop = panState.scrollTop - dy
      }
    }

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 1) {
        e.preventDefault()
        panState = {
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: scroller.scrollLeft,
          scrollTop: scroller.scrollTop,
          button: 1,
          moved: true,
        }
        setIsPanning(true)
        return
      }
      if (e.button !== 0) return
      const target = e.target instanceof Element ? e.target : null
      if (
        target &&
        target.closest(
          '.ac-Flow-node, .ac-Flow-stepHead, .ac-Flow-excludedPill, .ac-Flow-subdagHead, .ac-Flow-subdagCloseBtn, .ac-Flow-subdagBtn, button, a, input, select, textarea, .ac-Flow-edgeHit',
        )
      ) {
        return
      }
      panState = {
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: scroller.scrollLeft,
        scrollTop: scroller.scrollTop,
        button: 0,
        moved: false,
      }
    }

    const onAuxClick = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
    }

    scroller.addEventListener('wheel', onWheel, { passive: false })
    scroller.addEventListener('mousedown', onMouseDown)
    scroller.addEventListener('auxclick', onAuxClick)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', endPan)
    window.addEventListener('blur', endPan)
    return () => {
      scroller.removeEventListener('wheel', onWheel)
      scroller.removeEventListener('mousedown', onMouseDown)
      scroller.removeEventListener('auxclick', onAuxClick)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', endPan)
      window.removeEventListener('blur', endPan)
    }
  }, [minZoom, maxZoom])

  // Re-measure edges during expand/collapse transitions.
  const firstSyncRef = useRef(true)
  useEffect(() => {
    if (firstSyncRef.current) {
      firstSyncRef.current = false
      return
    }
    let rafId = 0
    const start = performance.now()
    const step = (now: number) => {
      setResizeTick((t) => t + 1)
      if (now - start < 220) rafId = window.requestAnimationFrame(step)
    }
    rafId = window.requestAnimationFrame(step)
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [expandedStageIds, expandedSubDagIds])

  useLayoutEffect(() => {
    const container = canvasRef.current
    if (!container || sharedStages.length === 0) {
      setRoutedEdges([])
      setOutputSockets([])
      return
    }
    const cRect = container.getBoundingClientRect()
    const scaleX = container.offsetWidth > 0 ? cRect.width / container.offsetWidth : 1
    const scaleY = container.offsetHeight > 0 ? cRect.height / container.offsetHeight : 1
    const sLeft = container.scrollLeft
    const sTop = container.scrollTop

    const toLocalRect = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      const left = (r.left - cRect.left) / (scaleX || 1) + sLeft
      const top = (r.top - cRect.top) / (scaleY || 1) + sTop
      const right = (r.right - cRect.left) / (scaleX || 1) + sLeft
      const bottom = (r.bottom - cRect.top) / (scaleY || 1) + sTop
      return { left, top, right, bottom, width: right - left, height: bottom - top }
    }

    let nextGlobalCol = 0
    const stageLastGlobalCol: number[] = []
    const colIndexByNodeId = new Map<string, number>()
    const expandedSubDagByParent = new Map<string, DynamicSubDag<TMeta>>()
    const subDagMetaById = new Map<
      string,
      { parent: FlowNode<TMeta>; subDag: DynamicSubDag<TMeta>; sub: FlowNode<TMeta> }
    >()
    let hasWideCorridorStage = false

    for (const stage of sharedStages) {
      const visible =
        viewMode === 'narrowed'
          ? stage.nodes.filter((n) => getEffectiveNarrowed(n) === 'surviving' && !collapsedLanes[n.lane])
          : stage.nodes.filter((n) => !collapsedLanes[n.lane])

      const isStageExpanded = expandedStageSet.has(stage.stageIndex)
      const stageSubCols = isStageExpanded ? computeStageSubColumns(visible) : [visible]
      if (isStageExpanded && stageSubCols.length === 1 && visible.length > 0) {
        hasWideCorridorStage = true
      }

      for (const sc of stageSubCols) {
        let subColSpan = 1
        for (const n of sc) {
          const sd = expandedSubDagSet.has(n.id) ? subDagByParent.get(n.id) : undefined
          if (sd) subColSpan = Math.max(subColSpan, sd.colCount)
        }
        const baseCol = nextGlobalCol
        for (const n of sc) {
          const sd = expandedSubDagSet.has(n.id) ? subDagByParent.get(n.id) : undefined
          if (sd) {
            expandedSubDagByParent.set(n.id, sd)
            for (const sub of sd.children) {
              const offset = sd.subColByNodeId.get(sub.id) ?? 0
              colIndexByNodeId.set(sub.id, baseCol + offset)
              subDagMetaById.set(sub.id, { parent: n, subDag: sd, sub })
            }
          } else {
            colIndexByNodeId.set(n.id, baseCol)
          }
        }
        nextGlobalCol += subColSpan
      }
      stageLastGlobalCol.push(Math.max(0, nextGlobalCol - 1))
    }

    const totalGlobalCols = Math.max(1, nextGlobalCol)

    const resolveIncomingTargetIds = (rawTargetId: string): string[] => {
      const sd = expandedSubDagByParent.get(rawTargetId)
      if (sd && sd.entryNodeIds.length > 0) return sd.entryNodeIds
      return [rawTargetId]
    }

    const routingNodes: RoutingNodeInput[] = []
    const nodeById = new Map<string, FlowNode<TMeta>>()
    for (const stage of sharedStages) {
      for (const n of stage.nodes) {
        const ns = getEffectiveNarrowed(n)
        if (viewMode === 'narrowed' && ns !== 'surviving') continue
        if (collapsedLanes[n.lane]) continue

        const sd = expandedSubDagByParent.get(n.id)
        if (sd) {
          for (const sub of sd.children) {
            const subEl = nodeRefs.current[sub.id]
            if (!subEl) continue
            nodeById.set(sub.id, sub)
            const subNs = getEffectiveNarrowed(sub)
            const effNarrowed: 'surviving' | 'excluded' | 'archived' =
              ns !== 'surviving' || sub.status === 'archived'
                ? sub.status === 'archived'
                  ? 'archived'
                  : 'excluded'
                : subNs
            routingNodes.push({
              id: sub.id,
              lane: sub.lane || n.lane,
              laneOrder: laneOrderMap.get(n.lane) ?? 0,
              stageIndex: n.stage,
              colIndex: colIndexByNodeId.get(sub.id) ?? 0,
              rect: toLocalRect(subEl),
              narrowedState: effNarrowed,
            })
          }
          continue
        }

        const el = nodeRefs.current[n.id]
        if (!el) continue
        nodeById.set(n.id, n)
        routingNodes.push({
          id: n.id,
          lane: n.lane,
          laneOrder: laneOrderMap.get(n.lane) ?? 0,
          stageIndex: n.stage,
          colIndex: colIndexByNodeId.get(n.id) ?? 0,
          rect: toLocalRect(el),
          narrowedState: ns,
        })
      }
    }

    const routingNodeById = new Map(routingNodes.map((rn) => [rn.id, rn]))
    const routingEdges: RoutingEdgeInput[] = []
    const nextOutSockets: Array<{
      key: string
      nodeId: string
      exitKey: string
      x: number
      y: number
      semanticState: EdgeSemanticState
      connected: boolean
    }> = []

    for (const rn of routingNodes) {
      const subEntry = subDagMetaById.get(rn.id)
      if (subEntry) {
        const { parent, subDag, sub } = subEntry
        const srcEl = nodeRefs.current[sub.id]
        if (!srcEl) continue
        const effExits = resolveSubChildEffectiveExits(sub, subDag, parent)
        const isLinearSingle = effExits.length === 1
        const parentNs = getEffectiveNarrowed(parent)
        const subNs = getEffectiveNarrowed(sub)
        const isSubExcluded =
          parentNs !== 'surviving' || subNs !== 'surviving' || sub.status === 'archived'

        effExits.forEach(({ exit: ex, targets: rawTargets, synthetic }) => {
          const targets = Array.from(
            new Set(rawTargets.flatMap((tid) => resolveIncomingTargetIds(tid))),
          ).filter((tid) => tid !== sub.id)
          const portEl =
            isLinearSingle || synthetic
              ? headerRefs.current[sub.id] ?? srcEl
              : exitRefs.current[`${sub.id}:${ex.key}`] ?? srcEl
          const pRect = toLocalRect(portEl)
          const clampedPortY = Math.max(rn.rect.top + 8, Math.min(rn.rect.bottom - 8, pRect.top + pRect.height * 0.5))
          const hasVisibleTarget = targets.some((tid) => routingNodeById.has(tid))

          const targetStates = targets
            .map((tid) => routingNodeById.get(tid))
            .filter((t): t is RoutingNodeInput => Boolean(t))
            .map((t) =>
              classifyEdgeSemanticState({
                sourceStatus: sub.status,
                sourceNarrowedState: isSubExcluded ? 'excluded' : 'surviving',
                targetNarrowedState: t.narrowedState,
                exitCount: synthetic ? parent.exits.length : effExits.length,
                exitKey: ex.key,
                selectedOutcome: synthetic ? parent.selectedOutcome : sub.selectedOutcome,
              }),
            )

          const sockSem = classifyBundledSocketState({
            sourceStatus: sub.status,
            sourceNarrowedState: isSubExcluded ? 'excluded' : 'surviving',
            exitCount: synthetic ? parent.exits.length : effExits.length,
            exitKey: ex.key,
            selectedOutcome: synthetic ? parent.selectedOutcome : sub.selectedOutcome,
            targetStates,
          })

          nextOutSockets.push({
            key: `${sub.id}:${ex.key}${synthetic ? ':syn' : ''}`,
            nodeId: sub.id,
            exitKey: ex.key,
            x: rn.rect.right,
            y: clampedPortY,
            semanticState: sockSem,
            connected: hasVisibleTarget,
          })

          for (const tid of targets) {
            const t = routingNodeById.get(tid)
            if (!t) continue
            const semanticState = classifyEdgeSemanticState({
              sourceStatus: sub.status,
              sourceNarrowedState: isSubExcluded ? 'excluded' : 'surviving',
              targetNarrowedState: t.narrowedState,
              exitCount: synthetic ? parent.exits.length : effExits.length,
              exitKey: ex.key,
              selectedOutcome: synthetic ? parent.selectedOutcome : sub.selectedOutcome,
            })
            routingEdges.push({
              id: `${sub.id}:${ex.key}:${t.id}`,
              sourceId: sub.id,
              exitKey: ex.key,
              targetId: t.id,
              sourceLane: sub.lane || parent.lane,
              targetLane: t.lane,
              sourceCol: rn.colIndex,
              targetCol: t.colIndex,
              active: semanticState === 'decided',
              semanticState,
              crossLane: (sub.lane || parent.lane) !== t.lane,
              portY: clampedPortY,
            })
          }
        })
        continue
      }

      const n = nodeById.get(rn.id)!
      const srcEl = nodeRefs.current[n.id]
      if (!srcEl) continue
      const isLinearSingle = n.exits.length === 1
      const isCardCollapsed = isCollapsibleGateKind(n.kind, collapsibleKinds) && Boolean(collapsedGates[n.id])
      const exitCount = n.exits.length
      const nNs = getEffectiveNarrowed(n)

      n.exits.forEach((ex, exitIdx) => {
        const targets = Array.from(
          new Set(getExitTargetIds(ex).flatMap((tid) => resolveIncomingTargetIds(tid))),
        )
        let portY: number
        if (isCardCollapsed) {
          if (exitCount <= 1) {
            portY = rn.rect.top + rn.rect.height * 0.5
          } else {
            const safeTop = rn.rect.top + 14
            const safeBot = rn.rect.bottom - 14
            const frac = exitIdx / Math.max(1, exitCount - 1)
            portY = safeTop <= safeBot ? safeTop + (safeBot - safeTop) * frac : rn.rect.top + rn.rect.height * 0.5
          }
        } else {
          const portEl = isLinearSingle
            ? headerRefs.current[n.id] ?? srcEl
            : exitRefs.current[`${n.id}:${ex.key}`] ?? srcEl
          const pRect = toLocalRect(portEl)
          portY = pRect.top + pRect.height * 0.5
        }
        const clampedPortY = Math.max(rn.rect.top + 8, Math.min(rn.rect.bottom - 8, portY))
        const hasVisibleTarget = targets.some((tid) => routingNodeById.has(tid))

        const targetStates = targets
          .map((tid) => routingNodeById.get(tid))
          .filter((t): t is RoutingNodeInput => Boolean(t))
          .map((t) =>
            classifyEdgeSemanticState({
              sourceStatus: n.status,
              sourceNarrowedState: nNs,
              targetNarrowedState: t.narrowedState,
              exitCount: n.exits.length,
              exitKey: ex.key,
              selectedOutcome: n.selectedOutcome,
            }),
          )

        const socketSemantic = classifyBundledSocketState({
          sourceStatus: n.status,
          sourceNarrowedState: nNs,
          exitCount: n.exits.length,
          exitKey: ex.key,
          selectedOutcome: n.selectedOutcome,
          targetStates,
        })

        nextOutSockets.push({
          key: `${n.id}:${ex.key}`,
          nodeId: n.id,
          exitKey: ex.key,
          x: rn.rect.right,
          y: clampedPortY,
          semanticState: socketSemantic,
          connected: hasVisibleTarget,
        })

        for (const tid of targets) {
          const t = routingNodeById.get(tid)
          if (!t) continue
          const semanticState = classifyEdgeSemanticState({
            sourceStatus: n.status,
            sourceNarrowedState: nNs,
            targetNarrowedState: t.narrowedState,
            exitCount: n.exits.length,
            exitKey: ex.key,
            selectedOutcome: n.selectedOutcome,
          })
          routingEdges.push({
            id: `${n.id}:${ex.key}:${t.id}`,
            sourceId: n.id,
            exitKey: ex.key,
            targetId: t.id,
            sourceLane: n.lane,
            targetLane: t.lane,
            sourceCol: rn.colIndex,
            targetCol: t.colIndex,
            active: semanticState === 'decided',
            semanticState,
            crossLane: n.lane !== t.lane,
            portY: clampedPortY,
          })
        }
      })
    }

    const headerEls = Array.from(container.querySelectorAll<HTMLElement>('.ac-Flow-stepHead'))
    let minHeaderTop = Number.POSITIVE_INFINITY
    for (const hEl of headerEls) {
      const hr = toLocalRect(hEl)
      minHeaderTop = Math.min(minHeaderTop, hr.top)
    }
    const topCorridorCeilingY = Number.isFinite(minHeaderTop) ? minHeaderTop - 16 : undefined

    const extraFrameObstacles: FrameObstacle[] = []
    if (expandedSubDagByParent.size > 0) {
      const frameEls = Array.from(container.querySelectorAll<HTMLElement>('.ac-Flow-subdagFrame'))
      for (const [parentId, sd] of expandedSubDagByParent.entries()) {
        const frameEl = frameEls.find((el) => el.getAttribute('data-subdag-parent') === parentId)
        if (frameEl) {
          extraFrameObstacles.push({
            id: parentId,
            rect: toLocalRect(frameEl),
            memberIds: sd.childIdSet,
          })
        }
      }
    }

    const routed = routeEdges(routingNodes, routingEdges, {
      baseGap: hasWideCorridorStage ? 92 : DEFAULT_BASE_GAP,
      minLaneSpacing: hasWideCorridorStage ? 20 : 10,
      cornerRadius: 8,
      obstacleMargin: 6,
      wireStyle,
      topCorridorCeilingY,
      columnCount: totalGlobalCols,
      extraFrameObstacles,
    })

    let didRefine = false
    if (gapRefineCountRef.current < 3 && routed.columnGaps.length > 0 && sharedStages.length > 1) {
      const nextGaps = sharedStages.slice(0, -1).map((_, idx) => {
        const gIdx = stageLastGlobalCol[idx]
        return routed.columnGaps[gIdx]?.gapPx ?? DEFAULT_BASE_GAP
      })
      const changed = nextGaps.some((g, idx) => Math.abs((columnGaps[idx] ?? DEFAULT_BASE_GAP) - g) > 0.5)
      if (changed) {
        gapRefineCountRef.current += 1
        didRefine = true
        setColumnGaps(nextGaps)
      }
    }

    let minEdgeY = Number.POSITIVE_INFINITY
    for (const e of routed.edges) {
      for (const pt of e.points) {
        minEdgeY = Math.min(minEdgeY, pt.y)
      }
    }
    if (topPadRefineRef.current < 3) {
      if (Number.isFinite(minEdgeY) && minEdgeY < 18) {
        const needed = Math.ceil(18 - minEdgeY)
        const nextTopPad = Math.min(120, topPadExtra + needed)
        if (nextTopPad !== topPadExtra) {
          topPadRefineRef.current += 1
          didRefine = true
          setTopPadExtra(nextTopPad)
        }
      } else if (topPadExtra > 0 && (!Number.isFinite(minEdgeY) || minEdgeY > 40)) {
        const shrink = Number.isFinite(minEdgeY) ? Math.min(topPadExtra, Math.floor(minEdgeY - 24)) : topPadExtra
        if (shrink > 2) {
          topPadRefineRef.current += 1
          didRefine = true
          setTopPadExtra((prev) => Math.max(0, prev - shrink))
        }
      }
    }

    setRoutedEdges((prev) => (JSON.stringify(prev) === JSON.stringify(routed.edges) ? prev : routed.edges))
    setOutputSockets((prev) => (JSON.stringify(prev) === JSON.stringify(nextOutSockets) ? prev : nextOutSockets))
    const gridEl = gridRef.current
    if (!gridEl) return
    lastRoutedExtentRef.current = {
      rightMarginNeeded: routed.rightMarginNeeded,
      bottomMarginNeeded: routed.bottomMarginNeeded,
      maxX: routed.bounds.maxX,
      maxY: routed.bounds.maxY,
    }
    const intrinsic = computeIntrinsicCanvasSize({
      gridWidth: gridEl.offsetWidth,
      gridHeight: gridEl.offsetHeight,
      topPadExtra,
      rightMarginNeeded: routed.rightMarginNeeded,
      bottomMarginNeeded: routed.bottomMarginNeeded,
      boundsMaxX: routed.bounds.maxX,
      boundsMaxY: routed.bounds.maxY,
    })
    const { width: nextW, height: nextH, neededRight, neededBottom } = intrinsic
    const nextBorder = readShellBorderSize(shellRef.current)
    const rightChanged = Math.abs(rightPadExtra - neededRight) > 2
    const bottomChanged = Math.abs(bottomPadExtra - neededBottom) > 2
    if (rightChanged) didRefine = true
    if (bottomChanged) didRefine = true
    setRightPadExtra((prev) => (Math.abs(prev - neededRight) > 2 ? neededRight : prev))
    setBottomPadExtra((prev) => (Math.abs(prev - neededBottom) > 2 ? neededBottom : prev))
    setShellBorder((prev) => (prev.x === nextBorder.x && prev.y === nextBorder.y ? prev : nextBorder))
    setSvgSize((prev) => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }))
    setCanvasNaturalSize((prev) => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }))

    if (!didRefine) {
      layoutDirtyRef.current = false
      if (pendingFitRef.current) {
        pendingFitRef.current = false
        applyFitToDimensions(nextW, nextH)
      }
    }
  }, [
    sharedStages,
    viewMode,
    collapsedLanes,
    collapsedGates,
    expandedStageSet,
    expandedSubDagSet,
    subDagByParent,
    laneOrderMap,
    collapsibleKinds,
    resizeTick,
    columnGaps,
    topPadExtra,
    rightPadExtra,
    bottomPadExtra,
    wireStyle,
    zoom,
    inspectorOpen,
    applyFitToDimensions,
  ])

  const selectNode = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId)
      setInspectorOpen(true)
      setResizeTick((t) => t + 1)
    },
    [setSelectedNodeId],
  )

  const handleCloseInspector = useCallback(() => {
    setInspectorOpen(false)
    setResizeTick((t) => t + 1)
  }, [])

  const effectiveShowLaneBar = showLaneBar ?? derivedLanes.length > 1
  const showInspectorPane = showInspector && inspectorOpen && Boolean(selectedNode)

  const inputSocketDots = useMemo(() => {
    const seen = new Set<string>()
    const dots: Array<{ key: string; x: number; y: number; semanticState: EdgeSemanticState; traced: boolean; stageDim: boolean }> = []
    const hasTrace = Boolean(hoveredNodeId || hoveredExit || hoveredEdgeKey)
    for (const e of routedEdges) {
      const k = `${e.targetId}:${Math.round(e.x2 * 2)}:${Math.round(e.y2 * 2)}`
      if (seen.has(k)) continue
      seen.add(k)
      const isTraced =
        hoveredEdgeKey === e.key ||
        (hoveredExit ? e.sourceId === hoveredExit.nodeId && e.exitKey === hoveredExit.exitKey : false) ||
        (hoveredNodeId ? e.sourceId === hoveredNodeId || e.targetId === hoveredNodeId : false)
      const srcStage = nodeStageById.get(e.sourceId)
      const dstStage = nodeStageById.get(e.targetId)
      const isStageDim =
        focusState.hasPartialStageFocus &&
        !(
          (srcStage !== undefined && expandedStageSet.has(srcStage)) ||
          (dstStage !== undefined && expandedStageSet.has(dstStage))
        )
      dots.push({
        key: k,
        x: e.x2,
        y: e.y2,
        semanticState: e.semanticState,
        traced: hasTrace && isTraced,
        stageDim: isStageDim,
      })
    }
    return dots
  }, [routedEdges, hoveredNodeId, hoveredExit, hoveredEdgeKey, nodeStageById, focusState.hasPartialStageFocus, expandedStageSet])

  const renderCard = (
    node: FlowNode<TMeta>,
    options: { isSubNode?: boolean; parentNode?: FlowNode<TMeta>; subDag?: DynamicSubDag<TMeta> } = {},
  ) => {
    const { isSubNode = false, parentNode, subDag } = options
    const nodeNs = getEffectiveNarrowed(node)
    const isExcluded =
      nodeNs !== 'surviving' || (parentNode ? getEffectiveNarrowed(parentNode) !== 'surviving' : false)
    const statusKey: FlowStatus | 'excluded' = isExcluded && node.status !== 'archived' ? 'excluded' : node.status
    const statusText = resolvedStatusLabels[statusKey]
    const kindKey = node.kind ?? 'task'
    const kindText = resolvedKindLabels[kindKey] ?? kindKey
    const isSelected = node.id === selectedNodeId
    const isScopeDim = !isSubNode && scopeLane !== 'all' && node.lane !== scopeLane
    const isCollapsibleGate = !isSubNode && isCollapsibleGateKind(kindKey, collapsibleKinds)
    const isGateCollapsed = isCollapsibleGate && Boolean(collapsedGates[node.id])
    const selectedExitObj = node.selectedOutcome
      ? node.exits.find((ex) => ex.key === node.selectedOutcome) ?? null
      : null
    const nodeSubDag = !isSubNode ? subDagByParent.get(node.id) : undefined
    const nodePills = !isSubNode ? jumpPillsByNode.get(node.id) ?? [] : []

    const effExits =
      isSubNode && subDag && parentNode
        ? resolveSubChildEffectiveExits(node, subDag, parentNode).filter((r) => !r.synthetic)
        : node.exits.map((exit) => ({ exit, targets: getExitTargetIds(exit), synthetic: false }))

    const hasTrace = Boolean(hoveredNodeId || hoveredExit || hoveredEdgeKey)
    const isTraceConnected =
      hoveredNodeId === node.id ||
      hoveredExit?.nodeId === node.id ||
      routedEdges.some((e) => {
        if (hoveredEdgeKey === e.key) return e.sourceId === node.id || e.targetId === node.id
        if (hoveredExit) {
          return e.sourceId === hoveredExit.nodeId && e.exitKey === hoveredExit.exitKey && e.targetId === node.id
        }
        if (hoveredNodeId) {
          return (e.sourceId === hoveredNodeId && e.targetId === node.id) || (e.targetId === hoveredNodeId && e.sourceId === node.id)
        }
        return false
      })

    const exitCountClass =
      effExits.length === 0 ? 'exits-0' : effExits.length === 1 ? 'exits-1' : 'exits-multi'

    return (
      <div
        key={node.id}
        ref={(el) => {
          nodeRefs.current[node.id] = el
        }}
        data-node-id={node.id}
        data-lane={node.lane}
        data-kind={kindKey}
        data-parent-node-id={parentNode?.id}
        data-is-sub-node={isSubNode ? '1' : undefined}
        data-gate-collapsed={isGateCollapsed ? '1' : '0'}
        data-has-subdag={nodeSubDag ? '1' : '0'}
        className={[
          'ac-Flow-node',
          isSubNode ? 'ac-Flow-subnode' : '',
          `kind-${kindKey}`,
          `status-${node.status}`,
          exitCountClass,
          isGateCollapsed ? 'is-gate-compact' : '',
          isSelected ? 'is-selected' : '',
          isExcluded ? 'is-excluded' : '',
          isScopeDim ? 'is-scope-dim' : '',
          hasTrace ? (isTraceConnected ? 'is-trace-highlight' : 'is-trace-dim') : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onMouseEnter={() => setHoveredNodeId(node.id)}
        onMouseLeave={() => setHoveredNodeId((cur) => (cur === node.id ? null : cur))}
        onClick={(e) => {
          e.stopPropagation()
          selectNode(node.id)
        }}
      >
        <div
          className="ac-Flow-nodeTop"
          ref={(el) => {
            headerRefs.current[node.id] = el
          }}
        >
          {!isGateCollapsed && !isSubNode && (
            <span className="ac-Flow-nodeCode">
              {node.lane}-{node.stage}
            </span>
          )}
          <span className={`ac-Flow-kindBadge kind-${kindKey}`}>{kindText}</span>
          {!isGateCollapsed && renderCardBadge?.(node)}
          {!isGateCollapsed && node.mergeTag && (
            <span className="ac-Flow-mergeTag" title={node.mergeTag}>
              {node.mergeTag}
            </span>
          )}
          <span className="ac-Flow-nodeTopEnd">
            {isGateCollapsed ? (
              <span
                className={`ac-Flow-statusDot status-${statusKey}`}
                role="img"
                title={statusText}
                aria-label={statusText}
              />
            ) : (
              <span className={`ac-Flow-statusPill status-${statusKey}`}>{statusText}</span>
            )}
            {renderCardHeaderActions?.(node)}
            {isCollapsibleGate && (
              <button
                type="button"
                className="ac-Flow-gateToggleBtn"
                aria-expanded={!isGateCollapsed}
                aria-label={isGateCollapsed ? `Expand ${node.title}` : `Collapse ${node.title}`}
                title={isGateCollapsed ? 'Expand card' : 'Collapse to compact summary'}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleSingleGate(node.id)
                }}
              >
                {isGateCollapsed ? '▸' : '▾'}
              </button>
            )}
          </span>
        </div>

        <div className={`ac-Flow-nodeTitle${isGateCollapsed ? ' is-compact' : ''}`} title={node.title}>
          {node.title}
        </div>

        {isGateCollapsed ? (
          effExits.length >= 2 && (
            <div className="ac-Flow-gateCompactCue">
              {selectedExitObj ? (
                <span className="ac-Flow-gateCue is-decided">
                  <span className="ac-Flow-exitKey is-mini">{selectedExitObj.key}</span>
                  <span>{selectedExitObj.label}</span>
                </span>
              ) : (
                <span className="ac-Flow-gateCue">{effExits.length} exits</span>
              )}
            </div>
          )
        ) : (
          <>
            {node.summary && (
              <div className="ac-Flow-nodeSummary" title={node.summary}>
                {node.summary}
              </div>
            )}

            {nodePills.length > 0 && (
              <div className="ac-Flow-jumpPills">
                {nodePills.map((pill) => (
                  <button
                    key={`${pill.direction}-${pill.edgeKey}`}
                    type="button"
                    className={`ac-Flow-jumpPill dir-${pill.direction}`}
                    title={`${pill.label} — ${pill.otherTitle}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setCollapsedLanes((prev) => ({ ...prev, [pill.otherLane]: false }))
                      if (scopeLane !== 'all') setScopeLane(pill.otherLane)
                      selectNode(pill.otherNodeId)
                    }}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            )}

            {effExits.length >= 2 && (
              <div className="ac-Flow-exits">
                {effExits.map(({ exit: ex }) => {
                  const active = node.selectedOutcome === ex.key
                  return (
                    <button
                      key={ex.key}
                      ref={(el) => {
                        exitRefs.current[`${node.id}:${ex.key}`] = el
                      }}
                      type="button"
                      disabled={node.status === 'archived'}
                      className={`ac-Flow-exitBtn${active ? ' is-active' : ''}`}
                      title={ex.description ? `${ex.key}: ${ex.label} — ${ex.description}` : `${ex.key}: ${ex.label}`}
                      onMouseEnter={(e) => {
                        e.stopPropagation()
                        setHoveredExit({ nodeId: node.id, exitKey: ex.key })
                      }}
                      onMouseLeave={() =>
                        setHoveredExit((cur) =>
                          cur && cur.nodeId === node.id && cur.exitKey === ex.key ? null : cur,
                        )
                      }
                      onClick={(e) => {
                        e.stopPropagation()
                        onSelectExit?.(node, active ? null : ex.key)
                      }}
                    >
                      <span className="ac-Flow-exitKey">{ex.key}</span>
                      <span className="ac-Flow-exitLabel">{ex.label}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {(nodeSubDag || renderCardFooter) && (
              <div className="ac-Flow-nodeFoot">
                {renderCardFooter ? renderCardFooter(node) : <span />}
                {nodeSubDag && (
                  <button
                    type="button"
                    className="ac-Flow-subdagBtn"
                    data-subdag-toggle={node.id}
                    aria-expanded={expandedSubDagSet.has(node.id)}
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleSubDag(node.id)
                    }}
                  >
                    Sub-DAG ({nodeSubDag.children.length}) ⇄
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  const renderNodeOrSubDag = (node: FlowNode<TMeta>) => {
    const subDag = subDagByParent.get(node.id)
    if (subDag && expandedSubDagSet.has(node.id)) {
      const parentKindKey = node.kind ?? 'task'
      const parentKindLabel = resolvedKindLabels[parentKindKey] ?? parentKindKey
      return (
        <div
          key={`subdag-${node.id}`}
          className={`ac-Flow-subdagFrame${node.id === selectedNodeId ? ' is-selected' : ''}`}
          data-subdag-parent={node.id}
          data-subdag-cols={subDag.colCount}
        >
          <div className="ac-Flow-subdagHead">
            <div className="ac-Flow-subdagTitleWrap">
              <span className={`ac-Flow-kindBadge kind-${parentKindKey}`}>{parentKindLabel}</span>
              <span className="ac-Flow-subdagTitle" title={node.title}>
                {node.title}
              </span>
            </div>
            <button
              type="button"
              className="ac-Flow-subdagCloseBtn"
              data-subdag-close={node.id}
              onClick={(e) => {
                e.stopPropagation()
                toggleSubDag(node.id)
              }}
            >
              ⇄ Collapse
            </button>
          </div>
          <div className="ac-Flow-subdagCols">
            {subDag.subCols.map((sc, scIdx) => (
              <div key={scIdx} className="ac-Flow-subdagCol" data-subdag-col={scIdx}>
                {sc.map((sub) => renderCard(sub, { isSubNode: true, parentNode: node, subDag }))}
              </div>
            ))}
          </div>
        </div>
      )
    }
    return renderCard(node)
  }

  return (
    <div
      className={`ac-Flow${className ? ` ${className}` : ''}`}
      style={{ height, ...style }}
      role="region"
      aria-label={ariaLabel}
    >
      {showToolbar && (
        <div className="ac-Flow-toolbar">
          <div className="ac-Flow-ctrlGroup">
            <span className="ac-Flow-ctrlLabel">Wire</span>
            <div className="ac-Flow-seg" role="group" aria-label="Wire style">
              <button
                type="button"
                className={`ac-Flow-segBtn${wireStyle === 'orthogonal' ? ' is-active' : ''}`}
                aria-pressed={wireStyle === 'orthogonal'}
                onClick={() => setWireStyle('orthogonal')}
              >
                Orthogonal
              </button>
              <button
                type="button"
                className={`ac-Flow-segBtn${wireStyle === 'bezier' ? ' is-active' : ''}`}
                aria-pressed={wireStyle === 'bezier'}
                onClick={() => setWireStyle('bezier')}
              >
                Bezier
              </button>
            </div>
          </div>

          <div className="ac-Flow-ctrlGroup">
            <span className="ac-Flow-ctrlLabel">View</span>
            <div className="ac-Flow-seg" role="group" aria-label="View mode">
              <button
                type="button"
                className={`ac-Flow-segBtn${viewMode === 'narrowed' ? ' is-active' : ''}`}
                aria-pressed={viewMode === 'narrowed'}
                onClick={() => setViewMode('narrowed')}
              >
                Active path
              </button>
              <button
                type="button"
                className={`ac-Flow-segBtn${viewMode === 'full' ? ' is-active' : ''}`}
                aria-pressed={viewMode === 'full'}
                onClick={() => setViewMode('full')}
              >
                All nodes
              </button>
            </div>
          </div>

          <button
            type="button"
            className={`ac-Flow-btn${focusState.allStagesExpanded ? ' is-active' : ''}`}
            onClick={toggleAllStages}
          >
            {focusState.allStagesExpanded ? 'Collapse all' : 'Expand all'}
          </button>

          {gateNodeIds.length > 0 && (
            <button type="button" className="ac-Flow-btn" onClick={toggleAllGates}>
              {allGatesCollapsed ? 'Expand gates' : 'Compact gates'}
            </button>
          )}

          {hasAnyHorizontalFocus && (
            <button type="button" className="ac-Flow-btn" onClick={collapseAllExpansions}>
              Reset
            </button>
          )}

          <span className="ac-Flow-spacer" />

          <span className="ac-Flow-statPill">
            <strong className="ac-Flow-statStrong">{stats.surviving}</strong>/{stats.total} active
          </span>

          <div className="ac-Flow-ctrlGroup" role="group" aria-label="Canvas zoom">
            <button
              type="button"
              className="ac-Flow-btn is-compact"
              aria-label="Zoom out"
              onClick={() => {
                hasManualZoomRef.current = true
                setZoom((z) => Math.max(minZoom, Math.round((z - 0.15) * 100) / 100))
              }}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="ac-Flow-btn ac-Flow-zoomReadout"
              aria-label="Reset zoom to 100%"
              title="Click to reset zoom to 100%"
              onClick={() => {
                hasManualZoomRef.current = true
                setZoom(1)
              }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="ac-Flow-btn is-compact"
              aria-label="Zoom in"
              onClick={() => {
                hasManualZoomRef.current = true
                setZoom((z) => Math.min(maxZoom, Math.round((z + 0.15) * 100) / 100))
              }}
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              className="ac-Flow-btn is-compact"
              aria-label="Fit to canvas"
              title="Fit to canvas"
              onClick={() => {
                hasManualZoomRef.current = true
                handleFitGraph()
              }}
            >
              <Scan size={14} />
            </button>
          </div>
        </div>
      )}

      {effectiveShowLaneBar && (
        <div className="ac-Flow-laneBar" role="group" aria-label="Lane filters">
          <span className="ac-Flow-ctrlLabel">Lanes</span>
          <button
            type="button"
            className={`ac-Flow-laneChip${scopeLane === 'all' ? ' is-active' : ''}`}
            aria-pressed={scopeLane === 'all'}
            onClick={() => setScopeLane('all')}
          >
            All lanes
          </button>
          {derivedLanes.map((lane) => {
            const isActive = scopeLane === lane.id
            const isCollapsed = Boolean(collapsedLanes[lane.id])
            return (
              <button
                key={lane.id}
                type="button"
                className={`ac-Flow-laneChip${isActive ? ' is-active' : ''}${isCollapsed ? ' is-collapsed' : ''}`}
                aria-pressed={isActive}
                title={lane.description}
                onClick={() => setScopeLane(isActive ? 'all' : lane.id)}
              >
                {lane.label}
              </button>
            )
          })}
        </div>
      )}

      <div className={`ac-Flow-body${showInspectorPane ? '' : ' is-inspector-collapsed'}`}>
        <div className="ac-Flow-canvasCol">
          <div
            className={`ac-Flow-canvasScroll${isPanning ? ' is-panning' : ''}`}
            ref={canvasScrollRef}
          >
            {sharedStages.length === 0 ? (
              <div className="ac-Flow-empty">
                <strong>No stages to display</strong>
                <span>Add nodes or switch to All nodes to inspect archived entries.</span>
              </div>
            ) : (
              <div
                className={`ac-Flow-zoomSizer${canvasNaturalSize.width > 0 ? ' is-sized' : ''}`}
                style={{
                  width:
                    canvasNaturalSize.width > 0
                      ? Math.ceil((canvasNaturalSize.width + shellBorder.x) * zoom)
                      : undefined,
                  height:
                    canvasNaturalSize.height > 0
                      ? Math.ceil((canvasNaturalSize.height + shellBorder.y) * zoom)
                      : undefined,
                }}
              >
                <div
                  className="ac-Flow-shell"
                  ref={shellRef}
                  style={{
                    width: canvasNaturalSize.width > 0 ? canvasNaturalSize.width : undefined,
                    transform: zoom !== 1 ? `scale(${zoom})` : undefined,
                  }}
                >
                  <div
                    className="ac-Flow-dagWrap"
                    ref={canvasRef}
                    data-wire-style={wireStyle}
                    data-zoom={zoom}
                    style={
                      topPadExtra > 0 || rightPadExtra > 0 || bottomPadExtra > 0
                        ? {
                            paddingTop: 28 + topPadExtra,
                            paddingRight: 26 + rightPadExtra,
                            paddingBottom: 32 + bottomPadExtra,
                          }
                        : undefined
                    }
                    onTransitionEnd={() => setResizeTick((t) => t + 1)}
                  >
                    <svg
                      className="ac-Flow-edgesSvg"
                      width={svgSize.width || '100%'}
                      height={svgSize.height || '100%'}
                      aria-hidden="true"
                    >
                      {routedEdges.map((edge) => {
                        const hasTrace = Boolean(hoveredNodeId || hoveredExit || hoveredEdgeKey)
                        const isTraced =
                          hoveredEdgeKey === edge.key ||
                          (hoveredExit
                            ? edge.sourceId === hoveredExit.nodeId && edge.exitKey === hoveredExit.exitKey
                            : false) ||
                          (hoveredNodeId
                            ? edge.sourceId === hoveredNodeId || edge.targetId === hoveredNodeId
                            : false)
                        const isOutOfScope =
                          scopeLane !== 'all' && edge.sourceLane !== scopeLane && edge.targetLane !== scopeLane
                        const srcStage = nodeStageById.get(edge.sourceId)
                        const dstStage = nodeStageById.get(edge.targetId)
                        const isStageDim =
                          focusState.hasPartialStageFocus &&
                          !(
                            (srcStage !== undefined && expandedStageSet.has(srcStage)) ||
                            (dstStage !== undefined && expandedStageSet.has(dstStage))
                          )
                        const sem = edge.semanticState
                        const dashArr =
                          sem === 'excluded' ? '3 4' : sem === 'unselected' ? '4 4' : undefined
                        const strokeWidth = isTraced
                          ? sem === 'decided'
                            ? 2.6
                            : 2.2
                          : sem === 'decided'
                          ? 1.9
                          : sem === 'planned'
                          ? 1.45
                          : sem === 'unselected'
                          ? 1.3
                          : 1.15

                        return (
                          <g
                            key={edge.key}
                            data-edge-key={edge.key}
                            data-edge-kind={edge.kind}
                            data-edge-state={sem}
                            data-wire-style={edge.wireStyle}
                            data-cross-lane={edge.crossLane ? '1' : '0'}
                            data-x1={edge.x1}
                            data-y1={edge.y1}
                            data-x2={edge.x2}
                            data-y2={edge.y2}
                          >
                            <path
                              d={edge.d}
                              fill="none"
                              stroke="transparent"
                              strokeWidth={10}
                              className="ac-Flow-edgeHit"
                              onMouseEnter={() => setHoveredEdgeKey(edge.key)}
                              onMouseLeave={() => setHoveredEdgeKey((k) => (k === edge.key ? null : k))}
                            />
                            <path
                              d={edge.d}
                              fill="none"
                              strokeWidth={strokeWidth}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeDasharray={dashArr}
                              className={[
                                'ac-Flow-edgeLine',
                                `state-${sem}`,
                                isTraced ? 'is-traced' : '',
                                hasTrace && !isTraced ? 'is-dim' : '',
                                isOutOfScope ? 'is-out-of-scope' : '',
                                isStageDim ? 'is-stage-dim' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                            />
                          </g>
                        )
                      })}
                    </svg>

                    <div className="ac-Flow-dagGrid" ref={gridRef}>
                      {sharedStages.map((stage, colIdx) => {
                        const visibleNodes =
                          viewMode === 'narrowed'
                            ? stage.nodes.filter((n) => getEffectiveNarrowed(n) === 'surviving' && !collapsedLanes[n.lane])
                            : stage.nodes.filter((n) => !collapsedLanes[n.lane])
                        const excludedNodes =
                          viewMode === 'narrowed'
                            ? stage.nodes.filter((n) => getEffectiveNarrowed(n) === 'excluded')
                            : []
                        const isStageExpanded = expandedStageSet.has(stage.stageIndex)
                        const subCols = isStageExpanded ? computeStageSubColumns(visibleNodes) : [visibleNodes]
                        const isStageSplit = isStageExpanded && subCols.length > 1
                        const isWideCorridor = isStageExpanded && subCols.length === 1 && visibleNodes.length > 0
                        const hasExpandedSubDag = visibleNodes.some(
                          (n) => expandedSubDagSet.has(n.id) && subDagByParent.has(n.id),
                        )
                        const gapAfter = colIdx < sharedStages.length - 1 ? (columnGaps[colIdx] ?? DEFAULT_BASE_GAP) : 0
                        const isStageUnfocused = focusState.hasPartialStageFocus && !isStageExpanded

                        return (
                          <div
                            key={stage.stageIndex}
                            data-stage-index={stage.stageIndex}
                            data-stage-expanded={isStageExpanded ? '1' : '0'}
                            className={[
                              'ac-Flow-stepCol',
                              isStageSplit ? 'is-stage-split' : '',
                              isWideCorridor ? 'is-stage-wide' : '',
                              hasExpandedSubDag ? 'has-expanded-subdag' : '',
                              isStageUnfocused ? 'is-stage-unfocused' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            style={gapAfter > 0 ? { marginRight: gapAfter } : undefined}
                          >
                            <div className="ac-Flow-stepHead">
                              <button
                                type="button"
                                className={`ac-Flow-stepHeadBtn${isStageExpanded ? ' is-expanded' : ''}`}
                                data-stage-toggle={stage.stageIndex}
                                aria-expanded={isStageExpanded}
                                title={stage.description ?? 'Click to expand stage sub-columns (Shift/Cmd to multi-select)'}
                                onClick={(e) => toggleStage(stage.stageIndex, e.shiftKey || e.metaKey || e.ctrlKey)}
                              >
                                <div className="ac-Flow-stepHeadTop">
                                  <span className="ac-Flow-stageBadge">
                                    <span className="ac-Flow-stageCaret" aria-hidden="true">
                                      {isStageExpanded ? '▾' : '▸'}
                                    </span>
                                    Stage {stage.stageIndex}
                                  </span>
                                  {stage.scope && (
                                    <span className={`ac-Flow-stageScope tone-${stage.scopeTone}`}>
                                      {stage.scope}
                                    </span>
                                  )}
                                </div>
                                <div className="ac-Flow-stepHeadTitle">{stage.label}</div>
                              </button>
                            </div>

                            {isStageSplit ? (
                              <div className="ac-Flow-stageSubcols">
                                {subCols.map((sc, scIdx) => {
                                  const subHasExpanded = sc.some(
                                    (n) => expandedSubDagSet.has(n.id) && subDagByParent.has(n.id),
                                  )
                                  return (
                                    <div
                                      key={scIdx}
                                      data-stage-subcol={scIdx}
                                      className={`ac-Flow-stageSubcol${subHasExpanded ? ' has-expanded-subdag' : ''}`}
                                    >
                                      {sc.map((node) => renderNodeOrSubDag(node))}
                                    </div>
                                  )
                                })}
                              </div>
                            ) : (
                              visibleNodes.map((node) => renderNodeOrSubDag(node))
                            )}

                            {excludedNodes.map((node) => (
                              <button
                                key={node.id}
                                type="button"
                                className="ac-Flow-excludedPill"
                                data-excluded-pill={node.id}
                                title={`Excluded: ${node.title} — click to inspect`}
                                onClick={() => {
                                  setViewMode('full')
                                  selectNode(node.id)
                                }}
                              >
                                <span className="ac-Flow-excludedPillText">{node.title}</span>
                                <span>{resolvedStatusLabels.excluded}</span>
                              </button>
                            ))}
                          </div>
                        )
                      })}
                    </div>

                    {/* Crisp 8px circular port sockets rendered strictly on card.right / card.left */}
                    <svg
                      className="ac-Flow-socketsSvg"
                      width={svgSize.width || '100%'}
                      height={svgSize.height || '100%'}
                      aria-hidden="true"
                    >
                      {inputSocketDots.map((dot) => (
                        <circle
                          key={`in-${dot.key}`}
                          data-socket-kind="in"
                          data-socket-x={dot.x}
                          data-socket-y={dot.y}
                          cx={dot.x}
                          cy={dot.y}
                          r={dot.traced ? 4.2 : 3.7}
                          className={[
                            'ac-Flow-socket',
                            'is-connected',
                            `state-${dot.semanticState}`,
                            dot.traced ? 'is-traced' : '',
                            dot.stageDim ? 'is-stage-dim' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        />
                      ))}
                      {outputSockets.map((sock) => {
                        const hasTrace = Boolean(hoveredNodeId || hoveredExit || hoveredEdgeKey)
                        const isTraced =
                          hasTrace &&
                          (hoveredNodeId === sock.nodeId ||
                            (hoveredExit
                              ? hoveredExit.nodeId === sock.nodeId && hoveredExit.exitKey === sock.exitKey
                              : false) ||
                            (hoveredEdgeKey
                              ? routedEdges.some(
                                  (e) =>
                                    e.key === hoveredEdgeKey &&
                                    e.sourceId === sock.nodeId &&
                                    e.exitKey === sock.exitKey,
                                )
                              : false))
                        const srcStage = nodeStageById.get(sock.nodeId)
                        const isStageDim =
                          focusState.hasPartialStageFocus &&
                          !(srcStage !== undefined && expandedStageSet.has(srcStage))
                        return (
                          <circle
                            key={`out-${sock.key}`}
                            data-socket-kind="out"
                            data-socket-key={sock.key}
                            data-socket-state={sock.semanticState}
                            data-socket-x={sock.x}
                            data-socket-y={sock.y}
                            cx={sock.x}
                            cy={sock.y}
                            r={isTraced ? 4.4 : 3.9}
                            className={[
                              'ac-Flow-socket',
                              sock.connected ? 'is-connected' : '',
                              `state-${sock.semanticState}`,
                              isTraced ? 'is-traced' : '',
                              isStageDim ? 'is-stage-dim' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                          />
                        )
                      })}
                    </svg>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {showInspectorPane && selectedNode && (
          <aside className="ac-Flow-inspector" aria-label="Selected node details">
            {renderInspector ? (
              renderInspector({
                node: selectedNode,
                parentNode: selectedParentNode,
                close: handleCloseInspector,
                onSelectExit,
                hasSubDag: subDagByParent.has(selectedNode.id),
                isSubDagExpanded: expandedSubDagSet.has(selectedNode.id),
                toggleSubDag,
              })
            ) : (
              <>
                <div className="ac-Flow-inspHead">
                  <div>
                    <div className="ac-Flow-inspMeta">
                      <span className={`ac-Flow-kindBadge kind-${selectedNode.kind ?? 'task'}`}>
                        {resolvedKindLabels[selectedNode.kind ?? 'task'] ?? selectedNode.kind}
                      </span>
                      <span className={`ac-Flow-statusPill status-${selectedNode.status}`}>
                        {resolvedStatusLabels[selectedNode.status]}
                      </span>
                      <span className="ac-Flow-nodeCode">
                        {selectedNode.lane} · Stage {selectedNode.stage}
                      </span>
                    </div>
                    <h3 className="ac-Flow-inspTitle">{selectedNode.title}</h3>
                  </div>
                  <button
                    type="button"
                    className="ac-Flow-btn is-compact"
                    aria-label="Close inspector"
                    onClick={handleCloseInspector}
                  >
                    <X size={14} />
                  </button>
                </div>

                {selectedParentNode && (
                  <div className="ac-Flow-inspSection">
                    <span className="ac-Flow-inspLabel">Parent node</span>
                    <button
                      type="button"
                      className="ac-Flow-btn"
                      onClick={() => selectNode(selectedParentNode.id)}
                    >
                      <ArrowUp size={12} /> {selectedParentNode.title}
                    </button>
                  </div>
                )}

                {selectedNode.summary && <p className="ac-Flow-inspSummary">{selectedNode.summary}</p>}

                {selectedNode.exits.length > 0 && (
                  <div className="ac-Flow-inspSection">
                    <span className="ac-Flow-inspLabel">Exits ({selectedNode.exits.length})</span>
                    {selectedNode.exits.map((ex) => {
                      const active = selectedNode.selectedOutcome === ex.key
                      return (
                        <button
                          key={ex.key}
                          type="button"
                          className={`ac-Flow-exitBtn${active ? ' is-active' : ''}`}
                          onClick={() => onSelectExit?.(selectedNode, active ? null : ex.key)}
                        >
                          <span className="ac-Flow-exitKey">{ex.key}</span>
                          <span className="ac-Flow-exitLabel">{ex.label}</span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {subDagByParent.has(selectedNode.id) && (
                  <div className="ac-Flow-inspSection">
                    <span className="ac-Flow-inspLabel">Nested sub-DAG</span>
                    <button
                      type="button"
                      className="ac-Flow-btn"
                      onClick={() => toggleSubDag(selectedNode.id)}
                    >
                      {expandedSubDagSet.has(selectedNode.id) ? 'Collapse sub-DAG' : 'Expand sub-DAG in place'}
                    </button>
                  </div>
                )}
              </>
            )}
          </aside>
        )}
      </div>

      {showLegend && (
        <div className="ac-Flow-footer">
          <div className="ac-Flow-legend" aria-label="Edge semantic legend">
            {(['decided', 'planned', 'unselected', 'excluded'] as const).map((state) => (
              <span key={state} className="ac-Flow-legendItem">
                <span className={`ac-Flow-legendSwatch state-${state}`} aria-hidden="true" />
                {resolvedEdgeLabels[state]}
              </span>
            ))}
          </div>
          <span className="ac-Flow-hint">Click a stage header to split sub-columns · Drag canvas to pan · Cmd/Ctrl + wheel to zoom</span>
        </div>
      )}
    </div>
  )
}
