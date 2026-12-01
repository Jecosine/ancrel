import { useState } from 'react'
import { DataTable } from '@ancrel/workspace'

const rows = ['Atlas', 'Beacon', 'Cedar']
export function Sample({ pageSize }: { pageSize: number }) {
  const [page, setPage] = useState({ pageIndex: 0, pageSize })
  const [selected, setSelected] = useState<readonly string[]>([])
  const start = page.pageIndex * page.pageSize
  return <DataTable label="Projects" rows={rows.slice(start, start + page.pageSize)}
    columns={[{ id: 'name', header: 'Project', cell: name => name }]} rowKey={name => name}
    selectedKeys={selected} onSelectionChange={setSelected}
    pagination={page} totalRows={rows.length} onPaginationChange={setPage} />
}
