// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  ExecutionTracePanel,
  LiveStepTicker,
  TraceTimeline,
  WorkDispatchTree,
  formatDuration,
  type WorkGroup,
  type WorkTraceNode,
} from './index.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const traceNodes: readonly WorkTraceNode[] = [
  {
    id: 'agent',
    kind: 'agent',
    title: 'Planner',
    status: 'running',
    liveStep: { id: 's1', status: 'running', label: 'Reading workspace' },
    startedAt: 0,
    endedAt: 2000,
    durationMs: 2000,
    children: [
      {
        id: 'tool',
        kind: 'tool',
        title: 'Search files',
        status: 'done',
        tool: 'search',
        params: { query: 'split' },
        target: [{ id: 'host', label: 'Host', value: 'build-1' }],
        stages: [
          { id: 'yield', label: 'Primary check', status: 'done', durationMs: 700 },
          { id: 'trail', label: 'Trailing check', status: 'running', durationMs: 500 },
        ],
        startedAt: 0,
        endedAt: 1200,
        durationMs: 1200,
        result: '3 matches',
        children: [
          {
            id: 'step',
            kind: 'step',
            title: 'Read widths.ts',
            status: 'error',
            error: 'Permission denied',
            startedAt: 1200,
            endedAt: 2000,
            durationMs: 800,
          },
        ],
      },
    ],
  },
  {
    id: 'queued',
    kind: 'task',
    title: 'Summarize',
    status: 'queued',
    liveStep: { id: 'q1', status: 'queued', label: 'Waiting in queue' },
    startedAt: 2000,
    endedAt: 2300,
    durationMs: 300,
  },
]

const groups: readonly WorkGroup[] = [
  {
    id: 'g1',
    label: 'Dispatch',
    kind: 'orchestrator',
    summary: { running: 1, waitingConfirm: 1, total: 2 },
    nodes: traceNodes,
  },
]

/* ------------------------------------------------------------------ LiveStepTicker */

it('renders a single-line status ticker with visible duration, hint and detail action', () => {
  const onOpenDetail = vi.fn()
  render(
    <LiveStepTicker
      status="running"
      label="Reading workspace"
      elapsedMs={1400}
      hint="3 files"
      onOpenDetail={onOpenDetail}
      openDetailLabel="Open trace"
    />,
  )
  const ticker = document.querySelector('[data-ac="LiveStepTicker"]')!
  expect(ticker.getAttribute('data-status')).toBe('running')
  expect(screen.getByText('Reading workspace')).toBeTruthy()
  expect(screen.getByText('1.4s')).toBeTruthy()
  expect(screen.getByText('3 files')).toBeTruthy()
  const live = screen.getByRole('status')
  expect(live.textContent).toBe('Running: Reading workspace: 3 files')
  fireEvent.click(screen.getByRole('button', { name: 'Open trace' }))
  expect(onOpenDetail).toHaveBeenCalledTimes(1)
})

it('reserves no row for an empty ticker and throttles live announcements', () => {
  const empty = render(<LiveStepTicker status="queued" />)
  expect(empty.container.firstChild).toBeNull()
  cleanup()

  vi.useFakeTimers()
  const view = render(<LiveStepTicker status="running" label="Step A" />)
  expect(screen.getByRole('status').textContent).toBe('Running: Step A')
  view.rerender(<LiveStepTicker status="running" label="Step B" />)
  expect(screen.getByText('Step B')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('Running: Step A')
  act(() => { vi.advanceTimersByTime(500) })
  expect(screen.getByRole('status').textContent).toBe('Running: Step B')
})

/* ------------------------------------------------------------------ WorkDispatchTree */

it('renders group summary, tree semantics and compact ticker without child steps', () => {
  const onSelect = vi.fn()
  const onOpenDetail = vi.fn()
  render(
    <WorkDispatchTree
      label="Dispatch tree"
      groups={groups}
      variant="compact"
      activeId="agent"
      onSelect={onSelect}
      onOpenDetail={onOpenDetail}
      renderIcon={({ kind }) => <span data-testid={'icon-' + kind} />}
    />,
  )
  const tree = screen.getByRole('tree', { name: 'Dispatch tree' })
  expect(within(tree).getByText('Dispatch')).toBeTruthy()
  expect(within(tree).getByText('1 running')).toBeTruthy()
  expect(within(tree).getByText('1 waiting')).toBeTruthy()
  expect(within(tree).getByText('2 total')).toBeTruthy()
  expect(screen.getByTestId('icon-agent')).toBeTruthy()

  const items = within(tree).getAllByRole('treeitem')
  expect(items.map(item => item.getAttribute('aria-level'))).toEqual(['1', '1'])
  const agent = items[0]
  expect(agent.getAttribute('aria-expanded')).toBe('true')
  expect(agent.getAttribute('aria-selected')).toBe('true')
  expect(items[1].getAttribute('aria-expanded')).toBe('false')
  // A running node opens by default; a queued one stays closed.
  expect(screen.getByText('Reading workspace')).toBeTruthy()
  expect(screen.queryByText('Waiting in queue')).toBeNull()
  // Compact never renders child steps, even while another node is expanded.
  expect(screen.queryByText('Search files')).toBeNull()
  expect(screen.getAllByRole('treeitem')).toHaveLength(2)
  expect(items[0].querySelector('.ac-WorkDispatchTree-status')?.textContent).toContain('Running')

  fireEvent.click(items[1].querySelector('.ac-WorkDispatchTree-row')!)
  expect(onSelect).toHaveBeenCalledWith('queued')
  expect(screen.getByText('Waiting in queue')).toBeTruthy()
  fireEvent.click(items[0].querySelector('.ac-WorkDispatchTree-row')!)
  expect(screen.queryByText('Reading workspace')).toBeNull()
  expect(agent.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(agent.querySelector('.ac-WorkDispatchTree-row')!)
  fireEvent.click(screen.getAllByRole('button', { name: 'Open details' })[0])
  expect(onOpenDetail).toHaveBeenCalledWith('agent')
})

it('supports defaultExpandedIds, controlled expansion and expanded callbacks', () => {
  const onExpandedChange = vi.fn()
  render(
    <WorkDispatchTree label="Tree" groups={groups} variant="compact" defaultExpandedIds={[]} onExpandedChange={onExpandedChange} />,
  )
  expect(screen.getByRole('treeitem', { name: /Planner/ }).getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(screen.getByRole('treeitem', { name: /Planner/ }).querySelector('.ac-WorkDispatchTree-row')!)
  expect(onExpandedChange).toHaveBeenCalledWith('agent', true)
  expect(screen.getByRole('treeitem', { name: /Planner/ }).getAttribute('aria-expanded')).toBe('true')

  cleanup()
  const controlled = vi.fn()
  render(
    <WorkDispatchTree label="Tree" groups={groups} variant="compact" expandedIds={['queued']} onExpandedChange={controlled} />,
  )
  expect(screen.getByRole('treeitem', { name: /Planner/ }).getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByRole('treeitem', { name: /Summarize/ }).getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(screen.getByRole('treeitem', { name: /Planner/ }).querySelector('.ac-WorkDispatchTree-row')!)
  expect(controlled).toHaveBeenCalledWith('agent', true)
  // Still controlled: the tree does not change until the owner updates expandedIds.
  expect(screen.getByRole('treeitem', { name: /Planner/ }).getAttribute('aria-expanded')).toBe('false')
})

it('renders detailed child nodes with nested groups, tool, and duration text', () => {
  render(<WorkDispatchTree label="Detailed" groups={groups} variant="detailed" />)
  // Running nodes expand by default, so children of agent are visible one hop down.
  const tool = screen.getByRole('treeitem', { name: /Search files/ })
  expect(tool.getAttribute('aria-level')).toBe('2')
  expect(tool.getAttribute('aria-expanded')).toBe('false')
  expect(screen.getByText('search')).toBeTruthy()
  expect(screen.getByText('1.2s')).toBeTruthy()
  expect(screen.queryByText('Read widths.ts')).toBeNull()
  fireEvent.click(tool.querySelector('.ac-WorkDispatchTree-row')!)
  const nested = screen.getByRole('treeitem', { name: /Read widths.ts/ })
  expect(nested.getAttribute('aria-level')).toBe('3')
  expect(nested.closest('[role="group"]')).toBeTruthy()
  expect(screen.queryByText('Permission denied')).toBeNull()
  expect(screen.getByText('Error')).toBeTruthy()
})

it('navigates the tree with arrows, Home/End and Enter/Space using roving tabindex', () => {
  const onSelect = vi.fn()
  render(
    <WorkDispatchTree label="Tree" groups={groups} variant="compact" defaultExpandedIds={[]} onSelect={onSelect} />,
  )
  const tree = screen.getByRole('tree')
  const items = () => within(tree).getAllByRole('treeitem')
  const agent = items()[0]
  const queued = items()[1]
  expect(agent.tabIndex).toBe(0)
  expect(queued.tabIndex).toBe(-1)

  agent.focus()
  fireEvent.keyDown(agent, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(queued)
  expect(queued.tabIndex).toBe(0)
  expect(agent.tabIndex).toBe(-1)

  fireEvent.keyDown(queued, { key: 'ArrowRight' })
  expect(queued.getAttribute('aria-expanded')).toBe('true')
  fireEvent.keyDown(queued, { key: 'ArrowLeft' })
  expect(queued.getAttribute('aria-expanded')).toBe('false')

  fireEvent.keyDown(queued, { key: 'Home' })
  expect(document.activeElement).toBe(agent)
  fireEvent.keyDown(agent, { key: 'End' })
  expect(document.activeElement).toBe(queued)

  fireEvent.keyDown(queued, { key: 'ArrowUp' })
  fireEvent.keyDown(agent, { key: 'Enter' })
  expect(onSelect).toHaveBeenCalledWith('agent')
  expect(agent.getAttribute('aria-expanded')).toBe('true')
  fireEvent.keyDown(agent, { key: ' ' })
  expect(agent.getAttribute('aria-expanded')).toBe('false')
})

it('moves into and back out of nested detailed children with arrow keys', () => {
  render(<WorkDispatchTree label="Tree" groups={groups} variant="detailed" defaultExpandedIds={['agent']} />)
  const agent = screen.getByRole('treeitem', { name: /Planner/ })
  agent.focus()
  fireEvent.keyDown(agent, { key: 'ArrowRight' })
  const tool = screen.getByRole('treeitem', { name: /Search files/ })
  expect(document.activeElement).toBe(tool)
  fireEvent.keyDown(tool, { key: 'ArrowLeft' })
  expect(document.activeElement).toBe(agent)
})

it('renders empty state and supports custom icons', () => {
  const view = render(<WorkDispatchTree label="Empty" groups={[]} />)
  expect(screen.getByText('No work items')).toBeTruthy()
  view.rerender(<WorkDispatchTree label="Empty" groups={[]} emptyState={<span>Nothing yet</span>} />)
  expect(screen.getByText('Nothing yet')).toBeTruthy()
})

/* ------------------------------------------------------------------ ExecutionTracePanel + TraceTimeline */

it('renders a tree, selected-node detail, stages, targets and a labeled timeline', () => {
  const onSelect = vi.fn()
  render(<ExecutionTracePanel label="Trace" nodes={traceNodes} onSelect={onSelect} />)
  const panel = document.querySelector('[data-ac="ExecutionTracePanel"]') as HTMLElement
  const tree = within(panel).getByRole('tree', { name: 'Trace tree' })
  expect(within(tree).getByRole('treeitem', { name: /Planner/ })).toBeTruthy()
  expect(within(tree).getByRole('treeitem', { name: /Search files/ })).toBeTruthy()

  // First node is selected by default and its detail is shown.
  expect(within(panel).getByRole('heading', { level: 3, name: 'Planner' })).toBeTruthy()
  expect(within(panel).getAllByText('Running').length).toBeGreaterThan(0)

  fireEvent.click(within(tree).getByRole('treeitem', { name: /Search files/ }).querySelector('.ac-ExecutionTracePanel-row')!)
  expect(onSelect).toHaveBeenCalledWith('tool')
  expect(within(panel).getByRole('heading', { level: 3, name: 'Search files' })).toBeTruthy()
  expect(within(panel).getAllByText('search').length).toBeGreaterThan(0)
  expect(panel.querySelector('pre')?.textContent).toContain('"query": "split"')
  expect(within(panel).getByText('build-1')).toBeTruthy()
  expect(within(panel).getByText('Primary check')).toBeTruthy()
  expect(within(panel).getByText('Trailing check')).toBeTruthy()
  expect(within(panel).getByText('700ms')).toBeTruthy()
  expect(within(panel).getByText('3 matches')).toBeTruthy()
  expect(within(panel).getAllByText('Done').length).toBeGreaterThan(0)

  const timeline = within(panel).getByRole('region', { name: 'Trace timeline' })
  const rows = within(timeline).getAllByRole('button')
  expect(rows).toHaveLength(4)
  expect(rows.map(row => row.getAttribute('aria-label'))).toEqual([
    'Planner · Running · 2s',
    'Search files · Done · 1.2s',
    'Read widths.ts · Error · 800ms, +1.2s',
    'Summarize · Queued · 300ms, +2s',
  ])
  expect(rows.map(row => row.textContent)).toEqual([
    expect.stringContaining('2s'),
    expect.stringContaining('1.2s'),
    expect.stringContaining('800ms'),
    expect.stringContaining('300ms'),
  ])
  fireEvent.click(rows[2])
  expect(onSelect).toHaveBeenLastCalledWith('step')
  expect(within(panel).getByRole('heading', { level: 3, name: 'Read widths.ts' })).toBeTruthy()
  expect(within(panel).getByText('Permission denied')).toBeTruthy()
  expect(within(panel).getByRole('treeitem', { name: /Read widths.ts/ }).getAttribute('aria-selected')).toBe('true')
})

it('respects controlled selection, showTimeline and custom slots', () => {
  const onSelect = vi.fn()
  const view = render(
    <ExecutionTracePanel
      label="Trace"
      nodes={traceNodes}
      selectedId="step"
      showTimeline={false}
      onSelect={onSelect}
      renderNodeMeta={node => <span data-testid={'meta-' + node.id}>{node.kind}</span>}
      renderStage={(stage, node) => <span data-testid={'stage-' + node.id + '-' + stage.id}>{stage.label}</span>}
      renderDetail={node => <div data-testid="custom-detail">{node.title}</div>}
    />,
  )
  expect(screen.getByTestId('meta-agent')).toBeTruthy()
  expect(screen.queryByRole('region', { name: 'Trace timeline' })).toBeNull()
  expect(screen.getByTestId('custom-detail').textContent).toBe('Read widths.ts')
  fireEvent.click(screen.getByRole('treeitem', { name: /Planner/ }).querySelector('.ac-ExecutionTracePanel-row')!)
  expect(onSelect).toHaveBeenCalledWith('agent')
  expect(screen.getByTestId('custom-detail').textContent).toBe('Read widths.ts')
  view.rerender(<ExecutionTracePanel label="Trace" nodes={traceNodes} selectedId="tool" renderDetail={node => <div data-testid="custom-detail">{node.title}</div>} />)
  expect(screen.getByTestId('custom-detail').textContent).toBe('Search files')
  view.rerender(<ExecutionTracePanel label="Trace" nodes={traceNodes} selectedId="tool" renderStage={(stage, node) => <span data-testid={'stage-' + node.id + '-' + stage.id}>{stage.label}</span>} />)
  expect(screen.getByTestId('stage-tool-yield')).toBeTruthy()
  expect(screen.getByTestId('stage-tool-trail')).toBeTruthy()
})

it('shows an empty state and a placeholder for a null selection', () => {
  const view = render(<ExecutionTracePanel label="Trace" nodes={[]} emptyState={<span>No hops</span>} />)
  expect(screen.getByText('No hops')).toBeTruthy()
  view.rerender(<ExecutionTracePanel label="Trace" nodes={traceNodes} selectedId={null} />)
  expect(screen.getByText('Select a step to inspect its detail.')).toBeTruthy()
})

it('collapses nested trace nodes from the chevron without stealing selection', () => {
  const onSelect = vi.fn()
  render(<ExecutionTracePanel label="Trace" nodes={traceNodes} onSelect={onSelect} />)
  const agent = screen.getByRole('treeitem', { name: /Planner/ })
  expect(agent.getAttribute('aria-expanded')).toBe('true')
  fireEvent.click(agent.querySelector('.ac-ExecutionTracePanel-chevron')!)
  expect(agent.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('treeitem', { name: /Search files/ })).toBeNull()
  expect(onSelect).not.toHaveBeenCalled()
})

it('renders a standalone timeline with relative offsets and hides when no timing exists', () => {
  const onSelect = vi.fn()
  const nodes: WorkTraceNode[] = [
    { id: 'a', kind: 'step', title: 'First', status: 'done', startedAt: 1000, endedAt: 2000 },
    { id: 'b', kind: 'step', title: 'Second', status: 'running', startedAt: 1500, endedAt: 2600 },
  ]
  const view = render(<TraceTimeline label="Steps" nodes={nodes} selectedId="b" onSelect={onSelect} />)
  const rows = screen.getAllByRole('button')
  expect(rows).toHaveLength(2)
  expect(rows[0].getAttribute('aria-label')).toBe('First · Done · 1s')
  expect(rows[1].getAttribute('aria-label')).toBe('Second · Running · 1.1s, +500ms')
  expect(rows[1].getAttribute('aria-pressed')).toBe('true')
  const bar = rows[1].querySelector('.ac-TraceTimeline-bar') as HTMLElement
  expect(bar.style.getPropertyValue('--ac-private-trace-start')).toBe('31.25%')
  expect(bar.style.getPropertyValue('--ac-private-trace-size')).toBe('68.75%')
  fireEvent.click(rows[0])
  expect(onSelect).toHaveBeenCalledWith('a')
  view.rerender(<TraceTimeline label="Steps" nodes={[{ id: 'x', kind: 'step', title: 'Untimed', status: 'queued' }]} />)
  expect(view.container.firstChild).toBeNull()
})

it('formats durations from milliseconds to minutes', () => {
  expect(formatDuration(undefined)).toBe('')
  expect(formatDuration(0)).toBe('0ms')
  expect(formatDuration(999)).toBe('999ms')
  expect(formatDuration(1000)).toBe('1s')
  expect(formatDuration(1400)).toBe('1.4s')
  expect(formatDuration(12000)).toBe('12s')
  expect(formatDuration(65000)).toBe('1m 05s')
  expect(formatDuration(3660000)).toBe('1h 01m')
})
