'use client'

import { useState } from 'react'
import { Button } from '@ancrel/ui'
import { DataTable } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

const projects = [{ code: 'A', name: 'Atlas' }, { code: 'B', name: 'Beacon' }, { code: 'C', name: 'Cedar' }]

export default function App() {
  const [page, setPage] = useState({ pageIndex: 0, pageSize: 2 })
  const [keys, setKeys] = useState<readonly string[]>([])
  const [pinned, setPinned] = useState<readonly string[]>([])
  const start = page.pageIndex * page.pageSize
  return <DataTable label="Projects" rows={projects.slice(start, start + page.pageSize)}
    rowKey={row => row.code} selectedKeys={keys} onSelectionChange={setKeys}
    pagination={page} totalRows={projects.length} onPaginationChange={setPage}
    columns={[
      { id: 'name', header: 'Project', cell: row => row.name },
      { id: 'pinned', header: <>Pinned <Button size="sm" disabled={!keys.length}
          onClick={() => { setPinned([...new Set([...pinned, ...keys])]); setKeys([]) }}>
          Pin selected ({keys.length})
        </Button></>, cell: row => pinned.includes(row.code) ? 'Yes' : 'No' },
    ]} />
}
