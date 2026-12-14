'use client'

import { useState } from 'react'
import { Badge, Button, EmptyState, Select, StatusBadge } from '@ancrel/ui'
import { DataTable, FilterBar, type DataTableColumn } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

interface Project {
  name: string
  region: string
  pinned: boolean
  lastDeploy: string
  status: 'success' | 'info' | 'danger'
  statusLabel: string
}

const projects: Project[] = [
  { name: 'Atlas', region: 'East', pinned: true, lastDeploy: '2 hours ago', status: 'success', statusLabel: 'Passed' },
  { name: 'Beacon', region: 'East', pinned: false, lastDeploy: 'Yesterday', status: 'info', statusLabel: 'Running' },
  { name: 'Cedar', region: 'West', pinned: true, lastDeploy: '3 days ago', status: 'danger', statusLabel: 'Failed' },
]

const columns: DataTableColumn<Project>[] = [
  { id: 'name', header: 'Project', cell: row => row.name },
  { id: 'region', header: 'Region', cell: row => row.region },
  { id: 'lastDeploy', header: 'Last deploy', cell: row => row.lastDeploy },
  { id: 'status', header: 'Status', cell: row => <StatusBadge status={row.status} label={row.statusLabel} /> },
]

const labels = { search: 'Find a project', clear: 'Reset filters', count: (n: number) => `Active filters: ${n}` }

export default function App() {
  const [value, setValue] = useState('')
  const [pinned, setPinned] = useState(false)
  const [region, setRegion] = useState('')
  const count = Number(value !== '') + Number(pinned) + Number(region !== '')
  const results = projects.filter(item => item.name.toLowerCase().includes(value.toLowerCase())
    && (!pinned || item.pinned) && (!region || item.region === region))

  return <>
    <FilterBar label={labels.search} value={value} onValueChange={setValue}
      narrowMode="sheet" activeChips={pinned || region ? <>
        {pinned && <Button size="sm" onClick={() => setPinned(false)}>Remove pinned</Button>}
        {region && <Button size="sm" onClick={() => setRegion('')}>Remove {region}</Button>}
      </> : null}
      filters={<>
        <div className="ac-ButtonGroup" role="group" aria-label="Project selection">
          <Button aria-pressed={!pinned} onClick={() => setPinned(false)}>All</Button>
          <Button aria-pressed={pinned} onClick={() => setPinned(true)}>Pinned</Button>
        </div>
        <Select aria-label="Region" value={region} onChange={e => setRegion(e.currentTarget.value)}>
          <option value="">All regions</option><option>East</option><option>West</option>
        </Select>
      </>}
      actions={<>
        <Badge>{labels.count(count)}</Badge>
        <Button disabled={!count} onClick={() => { setValue(''); setPinned(false); setRegion('') }}>
          {labels.clear}
        </Button>
      </>} />
    <DataTable label="Projects" columns={columns} rows={results} rowKey={row => row.name}
      emptyState={<EmptyState title="No projects match" description="Reset a filter to see more projects." />} />
  </>
}
