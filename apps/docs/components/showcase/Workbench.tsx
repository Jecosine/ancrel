'use client'

import { useEffect, useState } from 'react'
import { ActivityRail, WorkspaceShell, type ShellPane } from '@ancrel/workspace'
import { Badge, Button, EmptyState, LoadingState, Select, StatusBadge, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow, TextInput, type Status } from '@ancrel/ui'
import { DEFAULT_CONTEXT, DENSITIES, THEMES, type Theme, type Density } from '@ancrel/tokens'
import { releaseHref } from '@/lib/paths'

type Project = { id: string; run: number; status: string; seconds: number; initialLines?: number
  log: { time: string; level: string; message: string }[]; files: { path: string; diff: string }[] }
const statuses: Record<string, Status> = { Passed: 'success', Running: 'info', Failed: 'danger', Queued: 'neutral' }
const views = [{ id: 'all', label: 'All runs', icon: '▦' }, { id: 'active', label: 'Active', icon: '◷' }, { id: 'failed', label: 'Failed', icon: '!' }]

export function Workbench({ projects }: { projects: Project[] }) {
  const [theme, setTheme] = useState<Theme>(DEFAULT_CONTEXT.theme)
  const [density, setDensity] = useState<Density>(DEFAULT_CONTEXT.density)
  const [view, setView] = useState('all')
  const [pane, setPane] = useState<ShellPane>('main')
  const [project, setProject] = useState(projects[0])
  const [fileIndex, setFileIndex] = useState(0)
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
    <header className="ac-build-header"><a href={releaseHref()}>Ancrel docs</a>
      <h1>Build Log &amp; Diff Workbench</h1><Badge variant="outline">Synthetic CI</Badge></header>
    <WorkspaceShell className="ac-build-shell" theme={theme} density={density}
      narrowBreakpoint={920} narrowPane={pane} onNarrowPaneChange={setPane}
      labels={{ showSidebar: 'Projects', showInspector: 'Changed files', backToMain: 'Back to log' }}
      split={{ leftConfig: { defaultWidth: 354, minWidth: 250, maxWidth: 500 },
        rightConfig: { defaultWidth: 308, minWidth: 220, maxWidth: 480 }, minCenterWidth: 280 }}
      titleBar={<div className="ac-build-toolbar"><strong>Run #{project.run}</strong>
        <label>Theme <Select size="sm" value={theme} onChange={e => setTheme(e.target.value as Theme)}
          options={THEMES.map(value => ({ value, label: value }))} /></label>
        <label>Density <Select size="sm" value={density} onChange={e => setDensity(e.target.value as Density)}
          options={DENSITIES.map(value => ({ value, label: value }))} /></label></div>}
      rail={<ActivityRail aria-label="Build views" items={views} selectedId={view} onSelect={next => {
        setView(next)
        if (!inView(project, next)) selectProject(projects.find(row => inView(row, next))!)
        setPane('sidebar')
      }} />}
      sidebar={<section className="ac-build-pane"><h2>Projects</h2><Table aria-label="Project builds"><TableHeader><TableRow>
        <TableHead>Project</TableHead><TableHead>Status</TableHead><TableHead numeric>Time</TableHead></TableRow></TableHeader>
        <TableBody>{projects.filter(row => inView(row, view)).map(row => <TableRow key={row.id} selected={project === row}>
          <TableCell><button type="button" className="ac-build-link" aria-pressed={row === project} onClick={() => selectProject(row)}>{row.id}</button></TableCell>
          <TableCell><StatusBadge status={statuses[status(row)]} label={status(row)} /></TableCell>
          <TableCell numeric>{elapsed(row)}s</TableCell></TableRow>)}</TableBody></Table></section>}
      inspector={<section className="ac-build-pane"><h2>Changed files</h2><ul className="ac-build-files">{project.files.map((entry, i) =>
        <li key={entry.path}><button type="button" className="ac-build-link" aria-pressed={i === fileIndex} onClick={() => setFileIndex(i)}>{entry.path}</button></li>)}</ul>
        <h3>Unified diff</h3><p>v0.1 plain <code>&lt;pre&gt;</code> preview · read-only</p>
        <pre tabIndex={0} className="ac-build-diff" aria-label="Unified diff"><code>{file.diff}</code></pre></section>}
      statusBar={<span className="ac-build-footer">{project.id} · {cursor} of {project.log.length} records</span>}>
      <section className="ac-build-pane"><h2>Build log</h2>
        <p><strong>{project.id}</strong> <StatusBadge status={statuses[status(project)]} label={status(project)} /></p>
        <div className="ac-build-filters"><label>Filter log<TextInput type="search" value={filter} onChange={e => setFilter(e.target.value)} /></label>
          <label>Level<Select value={level} onChange={e => setLevel(e.target.value)}
            options={['all', 'info', 'warn', 'error'].map(value => ({ value, label: value }))} /></label></div>
        <ol className="ac-build-log" aria-label="Log records">{lines.map(line => <li key={line.time}>
          <time>{line.time}</time> <span className="ac-build-level">{line.level}</span> {line.message}</li>)}</ol>
        {!lines.length && <EmptyState title="No matching records" />}
        <div className="ac-build-stream"><Button size="sm" onClick={play}>{remaining ? streaming ? 'Pause stream' : 'Resume stream' : 'Replay log'}</Button>
          {remaining && streaming && <LoadingState inline label="Streaming records" />}</div>
      </section>
    </WorkspaceShell>
  </div>
}
