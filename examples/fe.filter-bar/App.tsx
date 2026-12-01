'use client'

import { useState } from 'react'
import { Badge, Button, Select } from '@ancrel/ui'
import { FilterBar } from '@ancrel/workspace'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'

const entries = [
  { name: 'Atlas', region: 'East', pinned: true },
  { name: 'Beacon', region: 'East', pinned: false },
  { name: 'Cedar', region: 'West', pinned: true },
]
const labels = { search: 'Find a project', clear: 'Reset filters', count: (n: number) => `Active filters: ${n}` }

export default function App() {
  const [value, setValue] = useState('')
  const [pinned, setPinned] = useState(false)
  const [region, setRegion] = useState('')
  const count = Number(value !== '') + Number(pinned) + Number(region !== '')
  const results = entries.filter(item => item.name.toLowerCase().includes(value.toLowerCase())
    && (!pinned || item.pinned) && (!region || item.region === region))

  return <>
    <FilterBar label={labels.search} value={value} onValueChange={setValue}
      filters={<>
        <div role="group" aria-label="Project selection">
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
    <ul aria-label="Projects">{results.map(item => <li key={item.name}>{item.name}</li>)}</ul>
  </>
}
