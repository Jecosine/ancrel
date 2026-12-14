'use client'

/**
 * Batch D galleries: the same-page variant, state and composition specimens for the
 * eight workspace and composite component pages. Every specimen sits on a
 * `ShowcaseStage` so it follows the stage's theme and density; none of them sets its
 * own. Each page renders one of these through `<Gallery item="fe.<id>" />`.
 */
import { useCallback, useMemo, useState, type ComponentType, type KeyboardEvent, type MouseEvent } from 'react'
import { Badge, Button, Disclosure, EmptyState, IconButton, LoadingState, Select, StatusBadge, type Status, type Tone } from '@ancrel/ui'
import {
  ActivityRail, ChatComposer, DataTable, FilterBar, NavTree, ResizableSplit, ResizeHandle, WorkspaceShell,
  type ActivityRailItem, type DataTableColumn, type NavTreeNode, type PaginationState, type ShellPane, type SplitWidths,
} from '@ancrel/workspace'
import { SimpleMarkdown } from '@ancrel/workspace/markdown'
import {
  EventList, Transcript, groupEvents,
  type EventGroup, type EventRecord, type TranscriptMessage,
} from '@ancrel/workspace/transcript'
import { ComponentGallery, GalleryCell, ShowcaseSection, ShowcaseStage } from '../stage'
import { Presets, ReviewComposer } from './responsive'
import './batch-d.css'

const svg = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round',
  strokeLinejoin: 'round', className: 'ac-BatchD-icon', 'aria-hidden': true, focusable: false,
} as const

const Icon = {
  grid: <svg {...svg}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>,
  upload: <svg {...svg}><path d="M12 3v12" /><path d="m7 8 5-5 5 5" /><path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></svg>,
  layers: <svg {...svg}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>,
  terminal: <svg {...svg}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m7 9 3 3-3 3" /><path d="M12 15h5" /></svg>,
  bookmark: <svg {...svg}><path d="M6 4h12v17l-6-4-6 4V4Z" /></svg>,
  sliders: <svg {...svg}><path d="M4 7h10" /><path d="M18 7h2" /><circle cx="16" cy="7" r="2" /><path d="M4 17h2" /><path d="M10 17h10" /><circle cx="8" cy="17" r="2" /></svg>,
  file: <svg {...svg}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" /><path d="M14 3v5h5" /></svg>,
  search: <svg {...svg}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>,
  clock: <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
}

type ForcedState = 'hover' | 'active' | 'focus'

/**
 * Marks the element a component forwards its ref to with the state attribute its own
 * CSS honours, for the two components that do not spread props onto that element.
 */
function useForcedState(state: ForcedState) {
  return useCallback((node: HTMLElement | null) => {
    if (node) node.dataset.state = state
  }, [state])
}

/* ------------------------------------------------------------------ FilterBar */

interface Deployment {
  id: string
  project: string
  commit: string
  environment: 'Production' | 'Preview' | 'Staging'
  region: string
  duration: string
  status: Status
  statusLabel: string
  when: string
  pinned: boolean
}

const deployments: readonly Deployment[] = [
  { id: 'd1', project: 'atlas-api', commit: '9f3c1ab', environment: 'Production', region: 'eu-central-1', duration: '2m 14s', status: 'success', statusLabel: 'Passed', when: '12 minutes ago', pinned: true },
  { id: 'd2', project: 'atlas-web', commit: '4b7e20d', environment: 'Production', region: 'us-east-1', duration: '3m 02s', status: 'info', statusLabel: 'Running', when: 'Just now', pinned: true },
  { id: 'd3', project: 'beacon-worker', commit: 'c10a5e7', environment: 'Preview', region: 'us-east-1', duration: '1m 47s', status: 'danger', statusLabel: 'Failed', when: '2 hours ago', pinned: false },
  { id: 'd4', project: 'cedar-console', commit: '77de41b', environment: 'Staging', region: 'eu-west-1', duration: '4m 31s', status: 'warning', statusLabel: 'Queued', when: 'Yesterday', pinned: false },
  { id: 'd5', project: 'delta-search', commit: '2a9f6c4', environment: 'Production', region: 'ap-southeast-1', duration: '2m 58s', status: 'success', statusLabel: 'Passed', when: '2 days ago', pinned: false },
]

const deploymentColumns: readonly DataTableColumn<Deployment>[] = [
  { id: 'project', header: 'Project', cell: row => <span className="ac-BatchD-mono">{row.project}</span> },
  { id: 'commit', header: 'Commit', cell: row => <span className="ac-BatchD-mono ac-BatchD-secondary">{row.commit}</span> },
  { id: 'environment', header: 'Environment', cell: row => row.environment },
  { id: 'region', header: 'Region', cell: row => <span className="ac-BatchD-mono">{row.region}</span> },
  { id: 'duration', header: 'Duration', cell: row => <span className="ac-BatchD-num">{row.duration}</span> },
  { id: 'status', header: 'Status', cell: row => <StatusBadge status={row.status} label={row.statusLabel} /> },
  { id: 'when', header: 'Last deploy', cell: row => row.when },
]

const matchesDeployment = (row: Deployment, query: string, scope: 'all' | 'pinned', environment: string) => {
  const needle = query.trim().toLowerCase()
  return (needle === '' || row.project.includes(needle) || row.commit.startsWith(needle)) &&
    (scope === 'all' || row.pinned) && (environment === '' || row.environment === environment)
}

function DeploymentExplorer({ compact = false }: { compact?: boolean }) {
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<'all' | 'pinned'>('all')
  const [environment, setEnvironment] = useState('')
  const active = Number(query !== '') + Number(scope === 'pinned') + Number(environment !== '')
  const rows = deployments.filter(row => matchesDeployment(row, query, scope, environment))
  return <div className="ac-BatchD-stack">
    <FilterBar narrowMode="sheet" filterButtonLabel={'Filters (' + active + ')'}
      activeChips={scope === 'pinned' || environment ? <>
        {scope === 'pinned' && <Button onClick={() => setScope('all')}>Pinned ×</Button>}
        {environment && <Button onClick={() => setEnvironment('')}>{environment} ×</Button>}
      </> : null}
      label={compact ? 'Find a compact deployment' : 'Find a deployment'} placeholder="Project or commit" value={query} onValueChange={setQuery}
      filters={<>
        <div className="ac-ButtonGroup" role="group" aria-label="Deployment scope">
          <Button aria-pressed={scope === 'all'} onClick={() => setScope('all')}>All</Button>
          <Button aria-pressed={scope === 'pinned'} onClick={() => setScope('pinned')}>Pinned</Button>
        </div>
        <Select aria-label="Environment" value={environment} onChange={event => setEnvironment(event.currentTarget.value)}>
          <option value="">All environments</option>
          <option value="Production">Production</option>
          <option value="Preview">Preview</option>
          <option value="Staging">Staging</option>
        </Select>
      </>}
      actions={<>
        <Badge tone={active ? 'accent' : 'neutral'}>{`Active filters: ${active}`}</Badge>
        <Button disabled={!active} onClick={() => { setQuery(''); setScope('all'); setEnvironment('') }}>Reset filters</Button>
      </>} />
    <DataTable label={compact ? 'Compact deployments' : 'Deployments'} columns={deploymentColumns} rows={rows} rowKey={row => row.id}
      emptyState={<EmptyState title="No deployment matches" description="Reset a filter, or search for another project or commit." />} />
  </div>
}

function DeploymentFilters({ label, query, scope, environment }: {
  label: string; query: string; scope: 'all' | 'pinned'; environment: string
}) {
  return <FilterBar label={label} placeholder="Project or commit" value={query} onValueChange={() => {}}
    filters={<>
      <div className="ac-ButtonGroup" role="group" aria-label={label + ' scope'}>
        <Button aria-pressed={scope === 'all'}>All</Button>
        <Button aria-pressed={scope === 'pinned'}>Pinned</Button>
      </div>
      <Select aria-label={label + ' environment'} value={environment} onChange={() => {}}>
        <option value="">All environments</option>
        <option value="Production">Production</option>
        <option value="Preview">Preview</option>
        <option value="Staging">Staging</option>
      </Select>
    </>} />
}

export function FilterBarGallery() {
  return <>
    <ShowcaseSection title="组合筛选" description="搜索、分段器、Select、计数与 Reset 放在同一个 search 地标内。启用数由调用方计算，Reset 在一次操作里恢复全部条件；结果由 DataTable 呈现。">
      <ShowcaseStage id="fe.filter-bar.composed" title="Deployments · composed filters" layout="wide" playground={false}>
        <div className="ac-BatchD-table"><DeploymentExplorer /></div>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="零结果与默认操作" description="没有匹配时，筛选栏保持原样，由结果区域的 emptyState 解释下一步。不传 actions 时，组件自己显示计数与 Clear。">
      <ShowcaseStage id="fe.filter-bar.states" title="FilterBar · result states" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="query=canary · 0 个结果" hint="筛选栏不变，DataTable 的 emptyState 接管表格体">
            <div className="ac-BatchD-stack">
              <DeploymentFilters label="Find a deployment (no matches)" query="canary" scope="all" environment="" />
              <DataTable label="Deployments (no matches)" columns={deploymentColumns.slice(0, 3)} rows={[]}
                rowKey={row => row.id}
                emptyState={<EmptyState title="No deployment matches" description="Reset a filter, or search for another project or commit." />} />
            </div>
          </GalleryCell>
          <GalleryCell label="未提供 actions" hint="只有搜索条件时，非空查询显示英文计数与 Clear">
            <div className="ac-BatchD-stack">
              <FilterBar label="Find a deployment (search only)" placeholder="Project or commit" value="atlas" onValueChange={() => {}} />
              <DataTable label="Deployments (search only)" columns={deploymentColumns.slice(0, 3)}
                rows={deployments.filter(row => matchesDeployment(row, 'atlas', 'all', ''))} rowKey={row => row.id} />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="紧凑工具栏密度" description="同一组筛选条件在 compact 密度下的控件高度与间距。密度由舞台画布提供，示例本身不设置。">
      <ShowcaseStage id="fe.filter-bar.compact" title="FilterBar · compact density" layout="wide" defaultDensity="compact" playground={false}>
        <div className="ac-BatchD-table"><DeploymentExplorer compact /></div>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ DataTable */

interface Build {
  id: string
  number: number
  branch: string
  commit: string
  seconds: number
  status: Status
  statusLabel: string
  started: string
}

const builds: readonly Build[] = [
  { id: 'b1284', number: 1284, branch: 'main', commit: '9f3c1ab', seconds: 134, status: 'success', statusLabel: 'Passed', started: '12 minutes ago' },
  { id: 'b1283', number: 1283, branch: 'feat/rail-focus', commit: '4b7e20d', seconds: 182, status: 'info', statusLabel: 'Running', started: '28 minutes ago' },
  { id: 'b1282', number: 1282, branch: 'fix/split-handle', commit: 'c10a5e7', seconds: 107, status: 'danger', statusLabel: 'Failed', started: '2 hours ago' },
  { id: 'b1281', number: 1281, branch: 'main', commit: '77de41b', seconds: 271, status: 'success', statusLabel: 'Passed', started: '5 hours ago' },
  { id: 'b1280', number: 1280, branch: 'chore/tokens', commit: '2a9f6c4', seconds: 96, status: 'success', statusLabel: 'Passed', started: 'Yesterday' },
  { id: 'b1279', number: 1279, branch: 'feat/transcript', commit: 'e5b0d31', seconds: 204, status: 'warning', statusLabel: 'Queued', started: 'Yesterday' },
  { id: 'b1278', number: 1278, branch: 'main', commit: '31fa9c0', seconds: 143, status: 'success', statusLabel: 'Passed', started: '2 days ago' },
  { id: 'b1277', number: 1277, branch: 'fix/composer-ime', commit: '8d2c4e6', seconds: 118, status: 'danger', statusLabel: 'Failed', started: '2 days ago' },
  { id: 'b1276', number: 1276, branch: 'main', commit: '5c7a1f2', seconds: 160, status: 'success', statusLabel: 'Passed', started: '3 days ago' },
  { id: 'b1275', number: 1275, branch: 'docs/gallery', commit: 'b0e83d9', seconds: 88, status: 'success', statusLabel: 'Passed', started: '3 days ago' },
  { id: 'b1274', number: 1274, branch: 'main', commit: '6a1d5b7', seconds: 229, status: 'success', statusLabel: 'Passed', started: '4 days ago' },
]

const duration = (seconds: number) => `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`

const buildColumns: readonly DataTableColumn<Build>[] = [
  { id: 'build', header: 'Build', cell: row => <span className="ac-BatchD-mono">#{row.number}</span> },
  { id: 'branch', header: 'Branch', cell: row => <span className="ac-BatchD-mono">{row.branch}</span> },
  { id: 'commit', header: 'Commit', cell: row => <span className="ac-BatchD-mono ac-BatchD-secondary">{row.commit}</span> },
  { id: 'duration', header: 'Duration', cell: row => <span className="ac-BatchD-num">{duration(row.seconds)}</span> },
  { id: 'status', header: 'Status', cell: row => <StatusBadge status={row.status} label={row.statusLabel} /> },
  { id: 'started', header: 'Started', cell: row => row.started },
]

const compactBuildColumns = buildColumns.filter(column => ['build', 'branch', 'status'].includes(column.id))

type BuildSort = 'newest' | 'longest' | 'shortest'

function BuildTable() {
  const [sort, setSort] = useState<BuildSort>('newest')
  const [page, setPage] = useState<PaginationState>({ pageIndex: 0, pageSize: 5 })
  const [selected, setSelected] = useState<readonly string[]>([])
  const [queued, setQueued] = useState<readonly string[]>([])
  const sorted = useMemo(() => [...builds].sort((left, right) => sort === 'newest' ? right.number - left.number
    : sort === 'longest' ? right.seconds - left.seconds : left.seconds - right.seconds), [sort])
  const start = page.pageIndex * page.pageSize
  const rows = sorted.slice(start, start + page.pageSize)
    .map(row => queued.includes(row.id) ? { ...row, status: 'warning' as const, statusLabel: 'Queued' } : row)
  function changeSort(next: BuildSort) {
    setSort(next)
    setPage(current => ({ ...current, pageIndex: 0 }))
  }
  return <div className="ac-BatchD-stack">
    <div className="ac-BatchD-spread">
      <div className="ac-ButtonGroup" role="group" aria-label="Sort builds">
        <Button aria-pressed={sort === 'newest'} onClick={() => changeSort('newest')}>Newest</Button>
        <Button aria-pressed={sort === 'longest'} onClick={() => changeSort('longest')}>Longest</Button>
        <Button aria-pressed={sort === 'shortest'} onClick={() => changeSort('shortest')}>Shortest</Button>
      </div>
      <div className="ac-BatchD-row">
        <span className="ac-BatchD-meta ac-BatchD-num">{`${selected.length} selected across pages`}</span>
        <Button variant="primary" disabled={!selected.length}
          onClick={() => { setQueued(current => [...new Set([...current, ...selected])]); setSelected([]) }}>
          {`Rerun selected (${selected.length})`}
        </Button>
      </div>
    </div>
    <DataTable label="Release builds" columns={buildColumns} rows={rows} rowKey={row => row.id}
      selectedKeys={selected} onSelectionChange={setSelected}
      pagination={page} totalRows={builds.length} onPaginationChange={setPage} />
  </div>
}

function SelectableBuilds() {
  const [selected, setSelected] = useState<readonly string[]>(['b1284', 'b1282'])
  return <DataTable label="Builds (partial selection)" columns={compactBuildColumns} rows={builds.slice(0, 4)}
    rowKey={row => row.id} selectedKeys={selected} onSelectionChange={setSelected} />
}

export function DataTableGallery() {
  return <>
    <ShowcaseSection title="批量操作、排序与分页" description="选择集合保存在调用方，跨页保留。排序由调用方完成后再传入当前页；批量操作把选中的构建重新排队。">
      <ShowcaseStage id="fe.data-table.selection" title="Builds · selection, sort and paging" layout="wide" playground={false}>
        <div className="ac-BatchD-table"><BuildTable /></div>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="加载、空表与选择状态" description="取数中与没有记录共用 emptyState 插槽。部分选中时表头复选框呈混合状态；不传 onSelectionChange 时复选框只读。">
      <ShowcaseStage id="fe.data-table.states" title="DataTable · loading, empty and selection states" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="loading" hint="rows=[] 且 emptyState 为 LoadingState">
            <DataTable label="Builds (loading)" columns={compactBuildColumns} rows={[]} rowKey={row => row.id}
              pagination={{ pageIndex: 0, pageSize: 5 }} totalRows={builds.length}
              emptyState={<LoadingState label="Loading builds" />} />
          </GalleryCell>
          <GalleryCell label="empty" hint="没有记录时给出原因与下一步">
            <DataTable label="Builds (empty)" columns={compactBuildColumns} rows={[]} rowKey={row => row.id}
              emptyState={<EmptyState title="No builds yet" description="Push a commit or rerun a build to see it here."
                action={<Button variant="primary" size="sm">Run a build</Button>} />} />
          </GalleryCell>
          <GalleryCell label="部分选中" hint="selectedKeys 覆盖当前页的一部分">
            <SelectableBuilds />
          </GalleryCell>
          <GalleryCell label="只读选择" hint="只有 selectedKeys，没有 onSelectionChange">
            <DataTable label="Builds (read-only selection)" columns={compactBuildColumns} rows={builds.slice(0, 4)}
              rowKey={row => row.id} selectedKeys={['b1283']} />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* --------------------------------------------------------------- ActivityRail */

function projectItems({ badges = false, disabled = false, href = false } = {}): ActivityRailItem[] {
  const link = (path: string) => href ? { href: '#' + path } : {}
  return [
    { id: 'overview', label: 'Overview', icon: Icon.grid, ...link('overview') },
    { id: 'deployments', label: 'Deployments', icon: Icon.upload, ...(badges && { badge: 121 }), ...link('deployments') },
    { id: 'environments', label: 'Environments', icon: Icon.layers, ...link('environments') },
    { id: 'logs', label: 'Logs', icon: Icon.terminal, ...(badges && { badge: 'dot' as const }), ...link('logs') },
    { id: 'saved', label: 'Saved', icon: Icon.bookmark, ...link('saved') },
    { id: 'settings', label: 'Settings', icon: Icon.sliders, ...(disabled && { disabled: true }), ...link('settings') },
  ]
}

const stayOnPage = (_id: string, event: MouseEvent | KeyboardEvent) => event.preventDefault()

export function ActivityRailGallery() {
  return <>
    <ShowcaseSection title="默认、选中、角标、禁用与键盘聚焦" description={'选中项带 aria-current="page"、无边框柔和胶囊与贴齐外侧直边缘的独立直立指示条。数字角标最多显示 99+，读屏仍读出精确数量；圆点表示有新内容。禁用项不参与键盘漫游。'}>
      <ShowcaseStage id="fe.activity-rail.states" title="ActivityRail · item states" layout="wide" playground={false}>
        <ComponentGallery className="ac-BatchD-gallery ac-BatchD-gallery--center ac-BatchD-gallery--rails">
          <GalleryCell label="默认" hint="未选中任何项">
            <ActivityRail aria-label="Project sections (default)" items={projectItems()} />
          </GalleryCell>
          <GalleryCell label="选中" hint="selectedId=deployments">
            <ActivityRail aria-label="Project sections (selected)" items={projectItems()} selectedId="deployments" />
          </GalleryCell>
          <GalleryCell label="角标" hint="badge=121 显示 99+ · badge=dot">
            <ActivityRail aria-label="Project sections (badges)" items={projectItems({ badges: true })} selectedId="overview" />
          </GalleryCell>
          <GalleryCell label="禁用" hint="disabled 的项被键盘跳过">
            <ActivityRail aria-label="Project sections (disabled item)" items={projectItems({ disabled: true })} selectedId="overview" />
          </GalleryCell>
          <GalleryCell label="键盘聚焦" hint="Tab 入口项：data-state=focus">
            <ActivityRail aria-label="Project sections (keyboard focus)" items={projectItems({ href: true })} selectedId="overview"
              onSelect={stayOnPage}
              renderLink={props => <a {...props} data-state={props.tabIndex === 0 ? 'focus' : undefined} />} />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="链接、图标模式与页脚" description="带 href 的项渲染为链接；路由场景用 renderLink 转发全部属性。showLabels={false} 隐藏可见文字但保留可访问名称。页脚可以放独立可聚焦的控件。">
      <ShowcaseStage id="fe.activity-rail.variants" title="ActivityRail · links, icons and footer" layout="wide" playground={false}>
        <ComponentGallery className="ac-BatchD-gallery ac-BatchD-gallery--center ac-BatchD-gallery--rails">
          <GalleryCell label="链接" hint="href 渲染为 <a>">
            <ActivityRail aria-label="Project sections (links)" items={projectItems({ href: true, badges: true })}
              selectedId="deployments" onSelect={stayOnPage} />
          </GalleryCell>
          <GalleryCell label="路由链接" hint="renderLink 转发 className、tabIndex 与 onKeyDown">
            <ActivityRail aria-label="Project sections (router links)" items={projectItems({ href: true })}
              selectedId="environments" onSelect={stayOnPage}
              renderLink={props => <a {...props} onClick={event => event.preventDefault()} />} />
          </GalleryCell>
          <GalleryCell label="图标模式" hint="showLabels={false}">
            <ActivityRail aria-label="Project sections (icons only)" items={projectItems({ badges: true })}
              selectedId="logs" showLabels={false} />
          </GalleryCell>
          <GalleryCell label="页脚与角标文案" hint="footer 插槽 · formatBadgeLabel">
            <ActivityRail aria-label="Project sections (footer)" items={projectItems({ badges: true })}
              selectedId="overview"
              formatBadgeLabel={item => item.badge === 'dot' ? `${item.label}, new activity` : `${item.label}, ${item.badge} unread`}
              footer={<IconButton aria-label="Keyboard shortcuts" icon={Icon.terminal} />} />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------- ResizableSplit */

const changedFiles = [
  { path: 'src/split/widths.ts', delta: '+6 −2' },
  { path: 'src/split/widths.test.ts', delta: '+18' },
  { path: 'src/split/handle.tsx', delta: '−3' },
]

const diffLines: readonly { kind: 'context' | 'add' | 'remove'; text: string }[] = [
  { kind: 'context', text: 'export function computeEffectiveWidths(input: WidthInput): EffectiveWidths {' },
  { kind: 'context', text: '  const container = input.container' },
  { kind: 'remove', text: '  const spare = container.width - input.minCenter' },
  { kind: 'add', text: '  // The first render runs before the observer reports a width.' },
  { kind: 'add', text: '  if (!Number.isFinite(container.width) || container.width <= 0) {' },
  { kind: 'add', text: '    return configuredWidths(input)' },
  { kind: 'add', text: '  }' },
  { kind: 'add', text: '  const spare = container.width - input.minCenter' },
  { kind: 'context', text: '  return allocate(spare, input)' },
  { kind: 'context', text: '}' },
]

function FileTree({ label }: { label: string }) {
  return <nav aria-label={label} className="ac-BatchD-stack" data-tight="">
    <p className="ac-BatchD-heading">Changed files</p>
    <ul className="ac-BatchD-list">
      {changedFiles.map(file => <li key={file.path} className="ac-BatchD-listItem">
        {Icon.file}<span className="ac-BatchD-mono">{file.path}</span>
        <span className="ac-BatchD-meta ac-BatchD-num">{file.delta}</span>
      </li>)}
    </ul>
  </nav>
}

function Diff() {
  return <div className="ac-BatchD-stack" data-tight="">
    <p className="ac-BatchD-heading">src/split/widths.ts</p>
    <pre className="ac-BatchD-log" tabIndex={0}>
      {diffLines.map((line, index) => line.kind === 'add' ? <ins key={index}>{line.text}</ins>
        : line.kind === 'remove' ? <del key={index}>{line.text}</del>
          : <span key={index}>{line.text}{'\n'}</span>)}
    </pre>
  </div>
}

function ReviewNotes({ label }: { label: string }) {
  return <aside aria-label={label} className="ac-BatchD-stack" data-tight="">
    <p className="ac-BatchD-heading">Review notes</p>
    <ul className="ac-BatchD-list">
      <li className="ac-BatchD-listItem"><Badge tone="warning">Blocking</Badge><span>Keep the configured widths until the container reports one.</span></li>
      <li className="ac-BatchD-listItem"><Badge tone="neutral">Nit</Badge><span>Name the guard so the next reader knows why it exists.</span></li>
      <li className="ac-BatchD-listItem"><Badge tone="success">Approved</Badge><span>Test covers an unmeasured container.</span></li>
    </ul>
  </aside>
}

function ReviewSplit() {
  const [widths, setWidths] = useState<SplitWidths>({ left: 240, right: 280 })
  return <div className="ac-BatchD-stack">
    <div className="ac-BatchD-spread">
      <span className="ac-BatchD-meta">拖动分隔线，或用 Tab 聚焦后按方向键（Shift 为 48 像素）、Home / End、双击复位。</span>
      <output className="ac-BatchD-meta ac-BatchD-num" aria-label="Committed widths">
        {`left ${widths.left ?? '—'} · right ${widths.right ?? '—'}`}
      </output>
    </div>
    <ResizableSplit className="ac-BatchD-split" storage={null} persistKey="batch-d-review"
      left={<FileTree label="Changed files" />}
      leftConfig={{ defaultWidth: 240, minWidth: 180, maxWidth: 360 }}
      right={<ReviewNotes label="Review notes" />}
      rightConfig={{ defaultWidth: 280, minWidth: 200, maxWidth: 480 }}
      labels={{ leftHandle: 'Resize file tree', rightHandle: 'Resize review notes' }}
      onWidthsChange={setWidths}>
      <Diff />
    </ResizableSplit>
  </div>
}

function HandleSpecimen({ label, state, initial }: { label: string; state?: ForcedState; initial: number }) {
  const [value, setValue] = useState(initial)
  const forced = useForcedState(state ?? 'hover')
  return <div className="ac-BatchD-handle">
    <ResizeHandle ref={state ? forced : undefined} side="left" value={value} min={180} max={360} label={label}
      onResize={setValue} onCommit={setValue} onReset={() => setValue(initial)} />
  </div>
}

export function ResizableSplitGallery() {
  return <>
    <ShowcaseSection title="拖拽与键盘调节" description="指针拖动只预览布局，松开或键盘调整结束时才提交并通知 onWidthsChange。分隔线在静止时只是一条发丝线。">
      <ShowcaseStage id="fe.resizable-split.interactive" title="Code review · three panes" layout="wide" playground={false}>
        <ReviewSplit />
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="最小与最大约束" description="侧栏宽度被夹在 minWidth 与 maxWidth 之间；到达边界后，方向键与拖动都不再改变宽度。">
      <ShowcaseStage id="fe.resizable-split.bounds" title="ResizableSplit · minimum and maximum" layout="wide" playground={false}>
        <ComponentGallery columns={1} className="ac-BatchD-gallery">
          <GalleryCell label="leftConfig 180 / 180 / 360" hint="defaultWidth 等于 minWidth：左栏已到下限">
            <ResizableSplit className="ac-BatchD-split ac-BatchD-split--short" storage={null}
              left={<FileTree label="Changed files (minimum)" />}
              leftConfig={{ defaultWidth: 180, minWidth: 180, maxWidth: 360 }}
              labels={{ leftHandle: 'Resize file tree (at minimum)' }}>
              <p className="ac-BatchD-body">The article keeps the remaining width.</p>
            </ResizableSplit>
          </GalleryCell>
          <GalleryCell label="leftConfig 360 / 180 / 360" hint="defaultWidth 等于 maxWidth：左栏已到上限">
            <ResizableSplit className="ac-BatchD-split ac-BatchD-split--short" storage={null}
              left={<FileTree label="Changed files (maximum)" />}
              leftConfig={{ defaultWidth: 360, minWidth: 180, maxWidth: 360 }}
              labels={{ leftHandle: 'Resize file tree (at maximum)' }}>
              <p className="ac-BatchD-body">The article keeps the remaining width.</p>
            </ResizableSplit>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="悬停显线手柄" description="手柄的可视宽度只有 1 像素，但命中区域更宽并跨在两侧面板的边缘上。指针或键盘到达时才显线。">
      <ShowcaseStage id="fe.resizable-split.handle" title="ResizeHandle · rest, hover, active and focus" layout="wide" playground={false}>
        <ComponentGallery columns={4} className="ac-BatchD-gallery">
          <GalleryCell label="静止" hint="发丝线，不抢面板的边">
            <HandleSpecimen label="Resize file tree (at rest)" initial={240} />
          </GalleryCell>
          <GalleryCell label="data-state=hover" hint="指针到达">
            <HandleSpecimen label="Resize file tree (hover)" state="hover" initial={240} />
          </GalleryCell>
          <GalleryCell label="data-state=active" hint="拖动中">
            <HandleSpecimen label="Resize file tree (active)" state="active" initial={240} />
          </GalleryCell>
          <GalleryCell label="data-state=focus" hint="键盘聚焦：内嵌焦点环">
            <HandleSpecimen label="Resize file tree (focus)" state="focus" initial={240} />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------- WorkspaceShell */

const workspaceFileNodes: readonly NavTreeNode[] = [
  {
    id: 'split-group',
    label: 'src/split',
    count: 3,
    defaultOpen: true,
    children: [
      { id: 'src/split/widths.ts', label: 'widths.ts' },
      { id: 'src/split/widths.test.ts', label: 'widths.test.ts' },
      { id: 'src/split/handle.tsx', label: 'handle.tsx' },
    ],
  },
]

function ReviewWorkspace({ label, pane }: { label: string; pane?: ShellPane }) {
  const [selectedFile, setSelectedFile] = useState('src/split/widths.ts')
  return <WorkspaceShell mainAs="div" defaultNarrowPane={pane}
    titleBar={<div className="ac-BatchD-row">
      <span className="ac-BatchD-heading">atlas-api</span>
      <Badge tone="neutral" variant="outline">main</Badge>
      <StatusBadge status="success" label="Deployed" />
    </div>}
    rail={<ActivityRail aria-label={label + ' sections'} items={projectItems({ badges: true })} selectedId="deployments" />}
    sidebar={<NavTree aria-label={label + ' files'} heading="Changed files" className="ac-BatchD-navTree"
      nodes={workspaceFileNodes} activeId={selectedFile} onSelect={setSelectedFile} />}
    inspector={<div className="ac-BatchD-stack" data-tight="">
      <p className="ac-BatchD-heading">Deployment</p>
      <dl className="ac-BatchD-facts">
        <dt>Build</dt><dd className="ac-BatchD-mono">#1284</dd>
        <dt>Commit</dt><dd className="ac-BatchD-mono">9f3c1ab</dd>
        <dt>Region</dt><dd className="ac-BatchD-mono">eu-central-1</dd>
        <dt>Duration</dt><dd className="ac-BatchD-num">2m 14s</dd>
        <dt>Author</dt><dd>Linnea Okafor</dd>
      </dl>
    </div>}
    statusBar={<div className="ac-BatchD-spread">
      <span className="ac-BatchD-meta">Build #1284 · 2m 14s</span>
      <span className="ac-BatchD-meta">eu-central-1</span>
    </div>}
    split={{
      storage: null, persistKey: 'batch-d-workspace',
      leftConfig: { defaultWidth: 220, minWidth: 180, maxWidth: 320 },
      rightConfig: { defaultWidth: 240, minWidth: 200, maxWidth: 360 },
      labels: { leftHandle: 'Resize ' + label + ' files', rightHandle: 'Resize ' + label + ' details' },
    }}>
    <div className="ac-BatchD-stack">
      <Diff />
      <p className="ac-BatchD-body">The first render runs before the observer reports a width, so the split now starts from the configured widths and re-measures on the next frame.</p>
    </div>
  </WorkspaceShell>
}

export function WorkspaceShellGallery() {
  return <>
    <Presets />
    <ShowcaseSection title="桌面三栏工作台" description="容器宽度达到断点时，侧栏、主栏与检查器交给 ResizableSplit，各自独立滚动；标题栏与状态栏固定在上下。">
      <ShowcaseStage id="fe.workspace-shell.desktop" title="atlas-api · review workspace" layout="flush" canvas="plain" playground={false}>
        <div className="ac-BatchD-shell"><ReviewWorkspace label="Desktop" /></div>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="紧凑密度" description="同一工作台在 compact 密度下：行高、控件高度与内边距一起收紧，布局结构不变。">
      <ShowcaseStage id="fe.workspace-shell.compact" title="atlas-api · compact density" layout="flush" canvas="plain" defaultDensity="compact" playground={false}>
        <div className="ac-BatchD-shell"><ReviewWorkspace label="Compact" /></div>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="legacy：折叠为单栏" description="容器宽度低于 narrowBreakpoint 时只挂载当前面板，标题栏提供切换按钮；返回主栏时焦点回到对应的标题栏按钮。">
      <ShowcaseStage id="fe.workspace-shell.narrow" title="WorkspaceShell · narrow container" layout="wide" canvas="plain" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="defaultNarrowPane=sidebar" hint="文件树占据整个内容区">
            <div className="ac-BatchD-narrow"><div className="ac-BatchD-shell" data-short="">
              <ReviewWorkspace label="Narrow sidebar" pane="sidebar" />
            </div></div>
          </GalleryCell>
          <GalleryCell label="defaultNarrowPane=inspector" hint="检查器占据整个内容区">
            <div className="ac-BatchD-narrow"><div className="ac-BatchD-shell" data-short="">
              <ReviewWorkspace label="Narrow inspector" pane="inspector" />
            </div></div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* --------------------------------------------------------------- ChatComposer */

function ComposerSpecimen({ label, initial = '', busy = false, disabled = false, compact = false, forcedFocus = false, attachment = false, shortcut }: {
  label: string
  initial?: string
  busy?: boolean
  disabled?: boolean
  compact?: boolean
  forcedFocus?: boolean
  attachment?: boolean
  shortcut?: 'enter' | 'mod-enter'
}) {
  const [draft, setDraft] = useState(initial)
  const [sending, setSending] = useState(busy)
  const forced = useForcedState('focus')
  return <div className="ac-BatchD-composer">
    <ChatComposer ref={forcedFocus ? forced : undefined} label={label} placeholder="Ask about build #1282"
      value={draft} onValueChange={setDraft} busy={sending} disabled={disabled} compact={compact} shortcut={shortcut}
      onSend={() => { setDraft(''); setSending(true) }} onInterrupt={() => setSending(false)}
      leading={attachment
        ? <Badge tone="neutral" variant="outline">build-1282.log</Badge>
        : <span className="ac-BatchD-meta ac-BatchD-num">{`${draft.length} characters`}</span>}
      trailing={<span className="ac-BatchD-meta">Shift+Enter for a new line</span>} />
  </div>
}

export function ChatComposerGallery() {
  return <>
    <ReviewComposer />
    <ShowcaseSection title="空草稿、多行输入与附件" description="空白草稿不能发送。回调拿到的是原始空格与换行。leading 与 trailing 槽位放附件与快捷键提示；compact 从一行起步。">
      <ShowcaseStage id="fe.chat-composer.drafts" title="ChatComposer · draft states" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="空草稿" hint="Send 禁用；快捷键提示为 Enter">
            <ComposerSpecimen label="Review note (empty draft)" />
          </GalleryCell>
          <GalleryCell label="多行输入" hint="Shift+Enter 换行，长草稿在文本框内滚动">
            <ComposerSpecimen label="Review note (multi-line draft)"
              initial={'The split renders before the observer reports a width.\nShould the first frame keep the configured widths?'} />
          </GalleryCell>
          <GalleryCell label="附件与快捷键提示" hint="leading 放附件，trailing 放说明">
            <ComposerSpecimen label="Review note (with attachment)" attachment
              initial="See the attached log around widths.ts:48." />
          </GalleryCell>
          <GalleryCell label="compact" hint="单行起步，控件用 sm 尺寸">
            <ComposerSpecimen label="Review note (compact)" compact initial="Ship it" />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="发送中、禁用与聚焦" description="busy 时主按钮换成 Stop，提示改为 Esc；此时发送不可用。Escape 可以在文本框或页脚控件上中断。聚焦时只有外壳上的一层焦点环。">
      <ShowcaseStage id="fe.chat-composer.busy" title="ChatComposer · busy, disabled and focus" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="busy" hint="Stop 取代 Send，提示为 Esc">
            <ComposerSpecimen label="Review note (sending)" busy />
          </GalleryCell>
          <GalleryCell label="busy + disabled" hint="中断也不可用，文本框只读">
            <ComposerSpecimen label="Review note (sending, disabled)" busy disabled />
          </GalleryCell>
          <GalleryCell label="聚焦态" hint="data-state=focus：外壳的一层环">
            <ComposerSpecimen label="Review note (focused)" forcedFocus initial="Reading the build log" />
          </GalleryCell>
          <GalleryCell label="shortcut=mod-enter" hint="macOS 显示 ⌘↵，其他平台显示 Ctrl+↵">
            <ComposerSpecimen label="Review note (Command or Ctrl+Enter)" shortcut="mod-enter" initial="Confirm the rerun" />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ----------------------------------------------------------------- Transcript */

const reviewMessages: readonly TranscriptMessage[] = [
  { id: 'm1', role: 'You', content: 'Why did build #1282 fail on fix/split-handle?' },
  { id: 'm2', role: 'tool', content: 'read build-1282.log · 412 lines\nmatch: "TypeError: Cannot read properties of undefined (reading \'width\')" at src/split/widths.ts:48' },
  { id: 'm3', role: 'trace', content: 'Compared widths.ts on fix/split-handle with main: 1 file changed, 6 insertions, 2 deletions.' },
  { id: 'm4', role: 'Assistant', content: 'The failing step is `pnpm test`. `computeEffectiveWidths` reads `container.width`, but the split renders before the observer reports a width, so the first call passes `undefined`.\n\n- Keep the configured widths until the container reports one.\n- Add a test for a container that has not been measured yet.' },
  { id: 'm5', role: 'You', content: 'Can you patch it?' },
  { id: 'm6', role: 'Assistant', content: 'Patched `widths.ts` and added `widths.test.ts`. The suite is green on the branch; open the diff to review.' },
]

const streamingMessages: readonly TranscriptMessage[] = [
  ...reviewMessages.slice(0, 3),
  { id: 'm4', role: 'Assistant', content: 'The failing step is `pnpm test`. `computeEffectiveWidths` reads `container.width`, but the split renders before the observer' },
]

const renderReview = (streaming: boolean) => (message: TranscriptMessage) =>
  typeof message.content === 'string'
    ? <SimpleMarkdown source={message.content} streaming={streaming && message.id === 'm4'} />
    : message.content

export function TranscriptGallery() {
  return <>
    <ShowcaseSection title="空态、流式输出与完整对话" description="三个阶段并排对照：没有消息时的空态、回复仍在到达的流式阶段，以及包含工具与轨迹折叠块的完整多轮对话。">
      <ShowcaseStage id="fe.transcript.phases" title="Review conversation · three phases" layout="wide" playground={false}>
        <ComponentGallery columns={3} className="ac-BatchD-gallery">
          <GalleryCell label="空态" hint="messages=[]">
            <div className="ac-BatchD-transcript"><Transcript label="Review conversation (empty)" messages={[]} /></div>
          </GalleryCell>
          <GalleryCell label="流式输出中" hint="保留消息 ID，只替换正文">
            <div className="ac-BatchD-stack" data-tight="">
              <div className="ac-BatchD-transcript">
                <Transcript label="Review conversation (streaming)" messages={streamingMessages} renderMessage={renderReview(true)} />
              </div>
              <LoadingState label="Receiving reply" inline />
            </div>
          </GalleryCell>
          <GalleryCell label="完整多轮对话" hint="tool 与 trace 默认折叠">
            <div className="ac-BatchD-transcript">
              <Transcript label="Review conversation (complete)" messages={reviewMessages} renderMessage={renderReview(false)} />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="正文渲染与角色" description="默认把字符串当作文本渲染并保留换行；renderMessage 可以按消息选择正文组件。角色为 trace、reasoning 或 tool 的消息渲染成可折叠的摘要。">
      <ShowcaseStage id="fe.transcript.bodies" title="Transcript · bodies and roles" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="默认文本" hint="不传 renderMessage">
            <div className="ac-BatchD-transcript">
              <Transcript label="Review conversation (plain text)" messages={reviewMessages.slice(0, 4)} />
            </div>
          </GalleryCell>
          <GalleryCell label="Markdown 正文" hint="renderMessage + SimpleMarkdown">
            <div className="ac-BatchD-transcript">
              <Transcript label="Review conversation (Markdown)" messages={[reviewMessages[3], reviewMessages[5]]} renderMessage={renderReview(false)} />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------ EventList */

const runEvents: readonly EventRecord[] = [
  { seq: 1, kind: 'notice', runId: 'run-1282', text: 'Run started for build #1282' },
  { seq: 2, kind: 'reasoning', runId: 'run-1282', itemId: 'plan', text: 'The failing step is the unit suite. Read the log before the source.' },
  { seq: 3, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'Reading ' },
  { seq: 4, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'the build log ' },
  { seq: 5, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'and the split sources.' },
  { seq: 6, kind: 'tool:read', runId: 'run-1282', text: 'build-1282.log (412 lines)' },
  { seq: 7, kind: 'tool:read', runId: 'run-1282', text: 'src/split/widths.ts (96 lines)' },
  { seq: 8, kind: 'tool:write', runId: 'run-1282', text: 'src/split/widths.ts · +6 −2' },
  { seq: 9, kind: 'error', runId: 'run-1282', text: 'Test run failed: 1 assertion in widths.test.ts' },
  { seq: 10, kind: 'delta', runId: 'run-1282', itemId: 'reply', text: 'The patch is in place; one assertion still fails.' },
]

const runTimes = new Map([[1, '10:04:05'], [2, '10:04:06'], [3, '10:04:08'], [6, '10:04:11'], [8, '10:04:19'], [9, '10:04:24'], [10, '10:04:27']])

function levelTone(kind: string): Tone {
  if (kind === 'error') return 'danger'
  if (kind === 'notice') return 'info'
  if (kind === 'reasoning') return 'warning'
  if (kind.startsWith('tool')) return 'accent'
  return 'neutral'
}

function RunGroup({ group }: { group: EventGroup }) {
  const first = group.events[0]
  const last = group.events[group.events.length - 1]
  const time = runTimes.get(group.firstSeq)
  return <Disclosure defaultOpen={group.firstSeq <= 3} summary={<>
    <Badge tone={levelTone(first.kind)}>{first.kind}</Badge>
    <span className="ac-EventList-meta">#{group.firstSeq}{last.seq !== first.seq && `–${last.seq}`}</span>
    {time && <time className="ac-BatchD-meta ac-BatchD-num" dateTime={time}>{time}</time>}
  </>}>
    {group.events.map(event => event.text).join('')}
  </Disclosure>
}

function RunTimeline() {
  const [order, setOrder] = useState<'oldest' | 'newest'>('oldest')
  return <div className="ac-BatchD-stack">
    <div className="ac-BatchD-spread">
      <div className="ac-ButtonGroup" role="group" aria-label="Event order">
        <Button aria-pressed={order === 'oldest'} onClick={() => setOrder('oldest')}>Oldest first</Button>
        <Button aria-pressed={order === 'newest'} onClick={() => setOrder('newest')}>Newest first</Button>
      </div>
      <span className="ac-BatchD-meta">分组键是首序号；倒序只反转分组，组内文本仍按到达顺序阅读。</span>
    </div>
    {order === 'oldest'
      ? <EventList events={runEvents} label="Run events" renderGroup={group => <RunGroup group={group} />} />
      : <ol className="ac-EventList-groups" aria-label="Run events, newest first">
        {groupEvents(runEvents).reverse().map(group => <li key={group.firstSeq}><RunGroup group={group} /></li>)}
      </ol>}
  </div>
}

const replacedEvents: readonly EventRecord[] = [
  ...runEvents.slice(0, 7),
  { seq: 8, kind: 'tool:write', runId: 'run-1282', text: 'src/split/widths.ts · pending' },
  { seq: 8, kind: 'tool:write', runId: 'run-1282', text: 'src/split/widths.ts · +6 −2' },
  { seq: 9, kind: 'error', runId: 'run-1282', text: 'Test run failed: 1 assertion in widths.test.ts' },
]

export function EventListGallery() {
  return <>
    <ShowcaseSection title="分组时间线与排序切换" description="相邻且同一 runId 与 itemId 的片段合并成一组，展开状态按首序号保持。排序切换用 ButtonGroup 与 aria-pressed 表示当前顺序。">
      <ShowcaseStage id="fe.event-list.timeline" title="Run #1282 · grouped timeline" layout="wide" playground={false}>
        <RunTimeline />
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="事件级别、折叠详情与重复序号" description="自定义行用 Badge 区分级别，用首序号查本地时间。initialExpandedCount 控制默认展开的组数；同一序号只保留最后到达的记录。">
      <ShowcaseStage id="fe.event-list.levels" title="EventList · levels, collapsed details and replacements" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="默认渲染" hint="Badge 显示种类，#序号 显示范围">
            <EventList events={runEvents} label="Run events (default rows)" initialExpandedCount={2} />
          </GalleryCell>
          <GalleryCell label="initialExpandedCount=0" hint="全部折叠，按需展开">
            <EventList events={runEvents} label="Run events (collapsed)" initialExpandedCount={0} />
          </GalleryCell>
          <GalleryCell label="renderGroup" hint="级别徽章、本地时间与可折叠详情">
            <EventList events={runEvents.slice(5)} label="Run events (custom rows)" renderGroup={group => <RunGroup group={group} />} />
          </GalleryCell>
          <GalleryCell label="重复序号" hint="seq 8 到达两次，只显示最后一条">
            <EventList events={replacedEvents} label="Run events (replaced sequence)" initialExpandedCount={0} />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/* ------------------------------------------------------------------- NavTree */

const treeLineSvg = {
  width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false,
} as const

const TreeIcon = {
  overview: <svg {...treeLineSvg}><rect x="2.5" y="2.5" width="11" height="11" rx="2.25" /><path d="M2.5 6.25h11M6.25 6.25v7.25" /></svg>,
  catalog: <svg {...treeLineSvg}><rect x="2.5" y="2.5" width="4.25" height="4.25" rx="1" /><rect x="9.25" y="2.5" width="4.25" height="4.25" rx="1" /><rect x="2.5" y="9.25" width="4.25" height="4.25" rx="1" /><rect x="9.25" y="9.25" width="4.25" height="4.25" rx="1" /></svg>,
  file: <svg {...treeLineSvg}><path d="M9.5 2.25H4.75a1.5 1.5 0 0 0-1.5 1.5v8.5a1.5 1.5 0 0 0 1.5 1.5h6.5a1.5 1.5 0 0 0 1.5-1.5V5.5L9.5 2.25Z" /><path d="M9.5 2.25V5.5h3.25" /></svg>,
}

const docsTreeNodes: readonly NavTreeNode[] = [
  { id: 'overview', label: 'Overview', href: '#overview', icon: TreeIcon.overview },
  { id: 'catalog', label: 'Catalog', href: '#catalog', icon: TreeIcon.catalog },
  {
    id: 'start',
    label: 'Start & Concepts',
    count: 4,
    defaultOpen: true,
    children: [
      { id: 'next-tw4', label: 'Next.js 与 Tailwind v4', href: '#next-tw4' },
      { id: 'vite-tw3', label: 'Vite 6 与 Tailwind v3', href: '#vite-tw3' },
    ],
  },
  {
    id: 'frontend',
    label: 'Frontend',
    count: 36,
    defaultOpen: true,
    children: [
      {
        id: 'ui',
        label: 'UI',
        count: 19,
        children: [
          { id: 'error-card', label: 'ErrorCard', href: '#error-card' },
          { id: 'field', label: 'Field', href: '#field' },
          { id: 'tabs', label: 'Tabs', href: '#tabs' },
        ],
      },
      {
        id: 'workspace',
        label: 'Workspace',
        count: 12,
        children: [
          { id: 'activity-rail', label: 'ActivityRail', href: '#activity-rail' },
          { id: 'nav-tree', label: 'NavTree', href: '#nav-tree' },
          { id: 'workspace-shell', label: 'WorkspaceShell', href: '#workspace-shell' },
        ],
      },
    ],
  },
  {
    id: 'backend',
    label: 'Backend',
    count: 5,
    children: [
      { id: 'task-runtime', label: 'Task Runtime', href: '#task-runtime' },
      { id: 'rsi-kernel', label: 'RSI Kernel', href: '#rsi-kernel' },
    ],
  },
]

const repoTreeNodes: readonly NavTreeNode[] = [
  {
    id: 'pkg-workspace',
    label: 'packages/frontend/workspace',
    count: 4,
    defaultOpen: true,
    children: [
      {
        id: 'dir-nav-tree',
        label: 'src/nav-tree',
        count: 3,
        defaultOpen: true,
        children: [
          { id: 'nav-tree-index', label: 'index.tsx', icon: TreeIcon.file },
          { id: 'nav-tree-css', label: 'nav-tree.css', icon: TreeIcon.file },
          { id: 'nav-tree-types', label: 'types.ts', icon: TreeIcon.file },
        ],
      },
      {
        id: 'dir-rail',
        label: 'src/rail',
        count: 1,
        children: [
          { id: 'rail-css', label: 'rail.css', icon: TreeIcon.file },
        ],
      },
    ],
  },
]

const stateMatrixNodes: readonly NavTreeNode[] = [
  { id: 'top-overview', label: 'Overview', href: '#top-overview', icon: TreeIcon.overview },
  {
    id: 'group-ui',
    label: 'UI Components',
    count: 4,
    defaultOpen: true,
    children: [
      { id: 'item-error-card', label: 'ErrorCard', href: '#item-error-card' },
      { id: 'item-field', label: 'Field', href: '#item-field' },
      { id: 'item-locked', label: 'DeprecatedSlot', disabled: true },
    ],
  },
]

function InteractiveDocsTree({ label, compact = false }: { label: string; compact?: boolean }) {
  const [active, setActive] = useState('field')
  return (
    <div className="ac-BatchD-pane" data-flush="">
      <NavTree
        aria-label={label}
        heading={compact ? 'Compact Tree' : 'Documentation'}
        nodes={docsTreeNodes}
        activeId={active}
        onSelect={(id, event) => {
          event.preventDefault()
          setActive(id)
        }}
      />
    </div>
  )
}

function InteractiveRepoTree({ label }: { label: string }) {
  const [active, setActive] = useState('nav-tree-css')
  return (
    <div className="ac-BatchD-pane" data-flush="">
      <NavTree
        aria-label={label}
        heading="Changed files"
        nodes={repoTreeNodes}
        activeId={active}
        onSelect={setActive}
      />
    </div>
  )
}

export function NavTreeGallery() {
  return <>
    <ShowcaseSection title="多级文档目录与工作台文件树" description="父级采用 14px 圆头单线旋转箭头，子列表 1px 笔直发丝导轨严格对齐父级箭头几何中轴。链接模式支持路由适配与前置图标，动作模式用于工作台文件选择。">
      <ShowcaseStage id="fe.nav-tree.hierarchy" title="NavTree · documentation and workspace file trees" layout="wide" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="多级文档导航树" hint="前置单线图标 · 活动分支导轨微亮 · 折叠分组静音计数">
            <InteractiveDocsTree label="Documentation preview tree" />
          </GalleryCell>
          <GalleryCell label="工作台文件选择树" hint="无 href 叶节点渲染为 button · 点击切换当前文件">
            <InteractiveRepoTree label="Changed files preview tree" />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="悬停、激活、键盘聚焦与禁用状态矩阵" description="悬停在笔直导轨上点亮中性细线段并浮现微胶囊底色；激活态在导轨上叠加 1.5px 笔直强调色竖线段，右侧物理脱开渲染柔和无框胶囊。">
      <ShowcaseStage id="fe.nav-tree.states" title="NavTree · hover, active, focus and disabled states" layout="wide" playground={false}>
        <ComponentGallery columns={4} className="ac-BatchD-gallery">
          <GalleryCell label="常态与禁用" hint="未选中 · 末项 disabled">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Default" nodes={stateMatrixNodes} />
            </div>
          </GalleryCell>
          <GalleryCell label="悬停态" hint="data-state=hover · 导轨中性直立细线">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Hover" nodes={stateMatrixNodes}
                renderLink={(props, node) => <a {...props} onClick={e => e.preventDefault()}
                  data-state={node.id === 'item-error-card' ? 'hover' : undefined} />} />
            </div>
          </GalleryCell>
          <GalleryCell label="激活态" hint='aria-current="page" · 1.5px 笔直强调线段'>
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Active" nodes={stateMatrixNodes} activeId="item-field"
                renderLink={props => <a {...props} onClick={e => e.preventDefault()} />} />
            </div>
          </GalleryCell>
          <GalleryCell label="键盘聚焦" hint="data-state=focus · 单层聚焦环不吞激活指示条">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Focus" nodes={stateMatrixNodes} activeId="item-field"
                renderLink={(props, node) => <a {...props} onClick={e => e.preventDefault()}
                  data-state={node.id === 'item-field' ? 'focus' : undefined} />} />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="折叠计数静音策略" description="默认 collapsed 仅在折叠分组右侧显示等宽弱化数字，展开后自动隐藏以消除整列数字噪音；也可切换为 always 或 never。">
      <ShowcaseStage id="fe.nav-tree.counts" title="NavTree · countVisibility modes" layout="wide" playground={false}>
        <ComponentGallery columns={3} className="ac-BatchD-gallery">
          <GalleryCell label='countVisibility="collapsed"' hint="默认：仅未展开分组显示计数">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Collapsed only" nodes={docsTreeNodes.slice(2)} activeId="field" countVisibility="collapsed"
                renderLink={props => <a {...props} onClick={e => e.preventDefault()} />} />
            </div>
          </GalleryCell>
          <GalleryCell label='countVisibility="always"' hint="展开与折叠分组均保留计数">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Always visible" nodes={docsTreeNodes.slice(2)} activeId="field" countVisibility="always"
                renderLink={props => <a {...props} onClick={e => e.preventDefault()} />} />
            </div>
          </GalleryCell>
          <GalleryCell label='countVisibility="never"' hint="隐藏全部计数角标">
            <div className="ac-BatchD-pane" data-flush="">
              <NavTree heading="Hidden counts" nodes={docsTreeNodes.slice(2)} activeId="field" countVisibility="never"
                renderLink={props => <a {...props} onClick={e => e.preventDefault()} />} />
            </div>
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
    <ShowcaseSection title="紧凑密度中轴锁定" description="切换到 compact 密度后，行高与间距同步收紧，1px 笔直导轨依旧严格居中对齐父级 14px 折叠箭头中轴。">
      <ShowcaseStage id="fe.nav-tree.compact" title="NavTree · compact density alignment" layout="wide" defaultDensity="compact" playground={false}>
        <ComponentGallery columns={2} className="ac-BatchD-gallery">
          <GalleryCell label="紧凑文档目录" hint="compact · 箭头与导轨同轴">
            <InteractiveDocsTree label="Compact documentation preview tree" compact />
          </GalleryCell>
          <GalleryCell label="紧凑工作台文件树" hint="compact · 文件树节点">
            <InteractiveRepoTree label="Compact changed files preview tree" />
          </GalleryCell>
        </ComponentGallery>
      </ShowcaseStage>
    </ShowcaseSection>
  </>
}

/** The `<Gallery item="fe.<id>" />` contract: one component per catalog item id. */
export const batchDGalleries: Record<string, ComponentType> = {
  'fe.filter-bar': FilterBarGallery,
  'fe.data-table': DataTableGallery,
  'fe.activity-rail': ActivityRailGallery,
  'fe.nav-tree': NavTreeGallery,
  'fe.resizable-split': ResizableSplitGallery,
  'fe.workspace-shell': WorkspaceShellGallery,
  'fe.chat-composer': ChatComposerGallery,
  'fe.transcript': TranscriptGallery,
  'fe.event-list': EventListGallery,
}
