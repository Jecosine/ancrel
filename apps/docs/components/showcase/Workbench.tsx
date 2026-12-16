'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { ActivityRail, FilterBar, NavTree, WorkspaceShell, type ActivityRailItem, type ShellPane } from '@ancrel/workspace'
import { Inline, Surface, Badge, Button, EmptyState, LoadingState, Select, StatusBadge, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow, type Status } from '@ancrel/ui'
import { DEFAULT_CONTEXT, DENSITIES, THEMES, type Theme, type Density } from '@ancrel/tokens'
import { UnifiedDiffBlock } from '@ancrel/workspace/diff'
import { releaseHref } from '@/lib/paths'

type Project = { id: string; run: number; status: string; seconds: number; initialLines?: number
  log: { time: string; level: string; message: string }[]; files: { path: string; diff: string }[] }
const statuses: Record<string, Status> = { Passed: 'success', Running: 'info', Failed: 'danger', Queued: 'neutral' }

function railIcon(paths: ReactNode) {
  return (
    <svg className="ac-build-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {paths}
    </svg>
  )
}

const fileIcon = (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="M9.5 2.25H4.75a1.5 1.5 0 0 0-1.5 1.5v8.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5V5.5L9.5 2.25Z" />
    <path d="M9.5 2.25V5.5h3.25" />
  </svg>
)

const views: ActivityRailItem[] = [
  { id: 'all', label: 'All runs', icon: railIcon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>) },
  { id: 'active', label: 'Active', icon: railIcon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v4.75l3 1.75" /></>) },
  { id: 'failed', label: 'Failed', icon: railIcon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 8v4.5M12 15.75h.01" /></>) },
]

export function Workbench({ projects }: { projects: Project[] }) {
  const [theme, setTheme] = useState<Theme>(DEFAULT_CONTEXT.theme)
  const [density, setDensity] = useState<Density>(DEFAULT_CONTEXT.density)
  const [view, setView] = useState('all')
  const [pane, setPane] = useState<ShellPane>('main')
  const [project, setProject] = useState(projects[0])
  const [fileIndex, setFileIndex] = useState(0)
  const [folded, setFolded] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(width < 920px)')
    const update = () => setFolded(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const [filter, setFilter] = useState('')
  const [level, setLevel] = useState('all')
  const [positions, setPositions] = useState<Record<string, number>>({})
  const position = (row: Project) => positions[row.id] ?? row.initialLines ?? row.log.length
  const cursor = position(project)
  const [streaming, setStreaming] = useState(project.status === 'Running')
  const file = project.files[fileIndex]
  const remaining = cursor < project.log.length
  useEffect(() => {
    if (!streaming || !remaining) return
    const timer = window.setTimeout(() => setPositions(previous => ({ ...previous, [project.id]: cursor + 1 })), 1000)
    return () => window.clearTimeout(timer)
  }, [cursor, streaming, remaining, project.id])
  function selectProject(next: Project) {
    setProject(next)
    setStreaming(next.status === 'Running' && position(next) < next.log.length)
    setFileIndex(0)
    setPane('main')
  }
  function inView(row: Project, group: string) {
    return group === 'all' || (group === 'active' ? ['Running', 'Queued'].includes(status(row)) : status(row) === 'Failed')
  }
  function play() {
    if (!remaining) setPositions(previous => ({ ...previous, [project.id]: 0 }))
    setStreaming(!remaining || !streaming)
  }
  const lines = project.log.slice(0, cursor).filter(line => (level === 'all' || line.level === level) &&
    [line.message, line.time, line.level].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
  function elapsed(row: Project) {
    if (position(row) === row.log.length) return row.seconds
    const last = row.log[position(row) - 1]
    return last ? (Date.parse('2000-01-01T' + last.time + 'Z') - Date.parse('2000-01-01T' + row.log[0].time + 'Z')) / 1000 : 0
  }
  function status(row: Project) {
    return row.status === 'Running' && position(row) === row.log.length ? 'Passed' : row.status
  }
  return <div className="ac-build-page">
    <Inline as="header" gap="inset" padding="inset" className="ac-build-header"><a href={releaseHref()}>Ancrel docs</a>
      <h1>Build Log &amp; Diff Workbench</h1><Badge variant="outline">Synthetic CI</Badge></Inline>
    <WorkspaceShell preset="workbench" className="ac-build-shell" theme={theme} density={density}
      narrowBreakpoint={920} narrowPane={pane} onNarrowPaneChange={setPane}
      labels={{ showSidebar: 'Projects', showInspector: 'Changed files', backToMain: 'Back to log' }}
      split={{ persistKey: 'ac-build:split', leftConfig: { defaultWidth: 354, minWidth: 250, maxWidth: 500 },
        rightConfig: { defaultWidth: 308, minWidth: 220, maxWidth: 480 }, minCenterWidth: 280 }}
      titleBar={<Inline gap="tight" padding="tight" role="region" aria-label="Run controls" className="ac-build-toolbar"><strong>Run #{project.run}</strong>
        <label>Theme <Select size="sm" value={theme} onChange={e => setTheme(e.target.value as Theme)}
          options={THEMES.map(value => ({ value, label: value }))} /></label>
        <label>Density <Select size="sm" value={density} onChange={e => setDensity(e.target.value as Density)}
          options={DENSITIES.map(value => ({ value, label: value }))} /></label></Inline>}
      rail={<ActivityRail aria-label="Build views" items={views} selectedId={view} onSelect={next => {
        setView(next)
        if (!inView(project, next)) selectProject(projects.find(row => inView(row, next))!)
        setPane('sidebar')
      }} />}
      sidebar={<section className="ac-build-pane"><h2>Projects</h2><Table aria-label="Project builds"><TableHeader><TableRow>
        <TableHead>Project</TableHead><TableHead>Status</TableHead><TableHead numeric>Time</TableHead></TableRow></TableHeader>
        <TableBody>{projects.filter(row => inView(row, view)).map(row => <TableRow key={row.id} selected={project === row}>
          <TableCell><Button variant="ghost" size="sm" aria-pressed={row === project} onClick={() => selectProject(row)}>{row.id}</Button></TableCell>
          <TableCell><StatusBadge status={statuses[status(row)]} label={status(row)} /></TableCell>
          <TableCell numeric>{elapsed(row)}s</TableCell></TableRow>)}</TableBody></Table></section>}
      inspector={<section className="ac-build-pane ac-build-changes"><h2>Changed files</h2>
        <NavTree aria-label="Changed files" className="ac-build-tree"
          nodes={project.files.map(entry => ({ id: entry.path, label: entry.path, icon: fileIcon }))}
          activeId={file.path}
          onSelect={path => setFileIndex(project.files.findIndex(entry => entry.path === path))} />
        <h3>Unified diff</h3><UnifiedDiffBlock narrowMode="files" diff={file.diff} /></section>}
      statusBar={<footer className="ac-build-footer">{project.id} · {cursor} of {project.log.length} records</footer>}>
      <section className="ac-build-pane"><h2>Build log</h2>
        <p><strong>{project.id}</strong> <StatusBadge status={statuses[status(project)]} label={status(project)} /></p>
        <FilterBar label="Filter log" placeholder="Filter log" value={filter} onValueChange={setFilter}
          narrowMode={folded ? 'sheet' : 'wrap'} filterButtonLabel="Level"
          activeChips={level === 'all' ? null : <Button onClick={() => setLevel('all')}>{level} ×</Button>}
          filters={<label>Level <Select value={level} onChange={e => setLevel(e.target.value)}
            options={['all', 'info', 'warn', 'error'].map(value => ({ value, label: value }))} /></label>} />
        <Surface as="ol" tone="sunken" radius="md" border="none" className="ac-build-log" aria-label="Log records">{lines.map(line => <li key={line.time}>
          <time>{line.time}</time> <span className="ac-build-level">{line.level}</span> {line.message}</li>)}</Surface>
        {!lines.length && <EmptyState title="No matching records" />}
        <Inline gap="inset"><Button size="sm" onClick={play}>{remaining ? streaming ? 'Pause stream' : 'Resume stream' : 'Replay log'}</Button>
          {remaining && streaming && <LoadingState inline label="Streaming records" />}</Inline>
      </section>
    </WorkspaceShell>
  </div>
}
