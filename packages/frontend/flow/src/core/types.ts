/**
 * Pure, DOM-free types for @ancrel/flow.
 */

export interface Point {
  x: number
  y: number
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

export type FlowNarrowedState = 'surviving' | 'excluded' | 'archived'
export type FlowStatus = 'planned' | 'active' | 'done' | 'archived'
export type FlowKind =
  | 'prerequisite'
  | 'gate'
  | 'checkpoint'
  | 'task'
  | 'handoff'
  | 'deliverable'
  | (string & {})

export type EdgeSemanticState = 'decided' | 'planned' | 'unselected' | 'excluded'
export type RoutedEdgeKind = 'adjacent' | 'same_col' | 'skip' | 'backward'
export type WireStyle = 'orthogonal' | 'bezier'

export interface FlowExit {
  key: string
  label: string
  description?: string
  targetId?: string
  targetIds?: string[]
  targetLabel?: string
}

export interface FlowNode<TMeta = unknown> {
  id: string
  parentId?: string | null
  isSubNode?: boolean
  lane: string
  stage: number
  kind?: FlowKind
  title: string
  summary?: string
  status: FlowStatus
  exits: FlowExit[]
  selectedOutcome?: string | null
  narrowedState?: FlowNarrowedState
  mergeTag?: string
  meta?: TMeta
}

export interface FlowStage {
  index: number
  label: string
  description?: string
  scope?: string
  scopeTone?: 'default' | 'accent' | 'warning' | 'info' | 'success'
}

export interface FlowLane {
  id: string
  label: string
  description?: string
  order?: number
  tone?: 'default' | 'accent' | 'warning' | 'info' | 'success'
}

export interface FlowEdge {
  id: string
  sourceId: string
  exitKey: string
  targetId: string
  sourceLane: string
  targetLane: string
  semanticState: EdgeSemanticState
  crossLane: boolean
}

export interface RoutingNodeInput {
  id: string
  lane: string
  laneOrder: number
  stageIndex: number
  colIndex: number
  rect: Rect
  narrowedState: FlowNarrowedState
}

export interface RoutingEdgeInput {
  id: string
  sourceId: string
  exitKey: string
  targetId: string
  sourceLane: string
  targetLane: string
  sourceCol: number
  targetCol: number
  active: boolean
  semanticState?: EdgeSemanticState
  crossLane: boolean
  portY: number
}

export interface RoutedEdge {
  key: string
  sourceId: string
  exitKey: string
  targetId: string
  sourceLane: string
  targetLane: string
  crossLane: boolean
  kind: RoutedEdgeKind
  wireStyle: WireStyle
  active: boolean
  semanticState: EdgeSemanticState
  lane: number
  points: Point[]
  d: string
  x1: number
  y1: number
  x2: number
  y2: number
  targetPortY: number
}

export interface IntraColumnOrderNode {
  id: string
  lane?: string | null
  exits: Array<{ targetId?: string; targetIds?: string[] }>
}

export interface ColumnGapSpec {
  colIndex: number
  concurrentLanes: number
  sameColLanes: number
  mainLanes: number
  gapPx: number
}

export interface FrameObstacle {
  id: string
  rect: Rect
  memberIds: Set<string>
}

export interface RouteOptions {
  baseGap?: number
  minLaneSpacing?: number
  cornerRadius?: number
  obstacleMargin?: number
  gutterPadding?: number
  wireStyle?: WireStyle
  /** Optional explicit horizontal corridor Y bands (e.g. midpoints between lane rows). */
  rowCorridorHints?: number[]
  /** Optional ceiling Y strictly above all stage headers so top outer wires never cross headers. */
  topCorridorCeilingY?: number
  /** Explicit column count (defaults to max colIndex + 1). */
  columnCount?: number
  /** Optional container rects (e.g. expanded sub-DAG frames) that external wires route around. */
  extraFrameObstacles?: FrameObstacle[]
}

export interface RoutingResult {
  edges: RoutedEdge[]
  columnGaps: ColumnGapSpec[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  leftMarginNeeded: number
  rightMarginNeeded: number
  topMarginNeeded: number
  bottomMarginNeeded: number
}

export interface JumpPillInfo {
  edgeKey: string
  direction: 'out' | 'in'
  nodeId: string
  exitKey?: string
  otherNodeId: string
  otherLane: string
  otherStage: number
  otherTitle: string
  label: string
}

export interface StageSubColumnNode {
  id: string
  exits: Array<{ targetId?: string; targetIds?: string[] }>
}

export interface DynamicSubDag<TMeta = unknown> {
  parentId: string
  children: FlowNode<TMeta>[]
  subCols: FlowNode<TMeta>[][]
  colCount: number
  subColByNodeId: Map<string, number>
  entryNodeIds: string[]
  exitNodeIds: string[]
  childIdSet: Set<string>
}

export interface DynamicSubDagMapResult<TMeta = unknown> {
  subDagByParent: Map<string, DynamicSubDag<TMeta>>
  subNodeToParent: Map<string, string>
  macroNodes: FlowNode<TMeta>[]
}
