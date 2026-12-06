'use client'

import { useState } from 'react'
import { Button, StatusBadge, type Status } from '@ancrel/ui'
import { DataTable, type DataTableColumn, type PaginationState } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './example.css'

interface Build {
  code: string
  number: number
  branch: string
  seconds: number
  status: Status
  statusLabel: string
}

const builds: Build[] = [
  { code: 'b1284', number: 1284, branch: 'main', seconds: 134, status: 'success', statusLabel: 'Passed' },
  { code: 'b1283', number: 1283, branch: 'feat/rail-focus', seconds: 182, status: 'info', statusLabel: 'Running' },
  { code: 'b1282', number: 1282, branch: 'fix/split-handle', seconds: 107, status: 'danger', statusLabel: 'Failed' },
  { code: 'b1281', number: 1281, branch: 'main', seconds: 271, status: 'success', statusLabel: 'Passed' },
  { code: 'b1280', number: 1280, branch: 'chore/tokens', seconds: 96, status: 'success', statusLabel: 'Passed' },
]

const columns: DataTableColumn<Build>[] = [
  { id: 'build', header: 'Build', cell: row => <span className="ac-BuildExample-mono">#{row.number}</span> },
  { id: 'branch', header: 'Branch', cell: row => <span className="ac-BuildExample-mono">{row.branch}</span> },
  { id: 'duration', header: 'Duration', cell: row => <span className="ac-BuildExample-num">{`${Math.floor(row.seconds / 60)}m ${String(row.seconds % 60).padStart(2, '0')}s`}</span> },
  { id: 'status', header: 'Status', cell: row => <StatusBadge status={row.status} label={row.statusLabel} /> },
]

type Sort = 'newest' | 'longest'

export default function App() {
  const [sort, setSort] = useState<Sort>('newest')
  const [page, setPage] = useState<PaginationState>({ pageIndex: 0, pageSize: 3 })
  const [keys, setKeys] = useState<readonly string[]>([])
  const [queued, setQueued] = useState<readonly string[]>([])
  const sorted = [...builds].sort((left, right) => sort === 'newest' ? right.number - left.number : right.seconds - left.seconds)
  const start = page.pageIndex * page.pageSize
  const rows = sorted.slice(start, start + page.pageSize)
    .map(row => queued.includes(row.code) ? { ...row, status: 'warning' as const, statusLabel: 'Queued' } : row)
  function changeSort(next: Sort) {
    setSort(next)
    setPage(current => ({ ...current, pageIndex: 0 }))
  }
  return <div className="ac-BuildExample">
    <div className="ac-BuildExample-toolbar">
      <div className="ac-ButtonGroup" role="group" aria-label="Sort builds">
        <Button aria-pressed={sort === 'newest'} onClick={() => changeSort('newest')}>Newest</Button>
        <Button aria-pressed={sort === 'longest'} onClick={() => changeSort('longest')}>Longest</Button>
      </div>
      <Button variant="primary" disabled={!keys.length}
        onClick={() => { setQueued(current => [...new Set([...current, ...keys])]); setKeys([]) }}>
        Rerun selected ({keys.length})
      </Button>
    </div>
    <DataTable label="Builds" rows={rows} rowKey={row => row.code} columns={columns}
      selectedKeys={keys} onSelectionChange={setKeys}
      pagination={page} totalRows={builds.length} onPaginationChange={setPage} />
  </div>
}
