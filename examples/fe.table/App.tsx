'use client'

import {
  StatusBadge,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

interface Job {
  id: string
  name: string
  status: 'success' | 'info' | 'danger'
  label: string
  files: number
  duration: number
}

// Ordered by duration, so the sorted column header describes the order that is shown.
const jobs: Job[] = [
  { id: 'build', name: 'Build packages', status: 'success', label: 'Passed', files: 38, duration: 214 },
  { id: 'test', name: 'Unit tests', status: 'success', label: 'Passed', files: 112, duration: 184 },
  { id: 'lint', name: 'Lint and types', status: 'success', label: 'Passed', files: 71, duration: 63 },
  { id: 'docs', name: 'Docs export', status: 'info', label: 'Running', files: 33, duration: 47 },
  { id: 'bundle', name: 'Bundle budget', status: 'danger', label: 'Failed', files: 9, duration: 41 },
]

export default function App() {
  return (
    <Table caption="Build jobs" stickyHeader>
      <TableHeader>
        <TableRow>
          <TableHead>Job</TableHead>
          <TableHead>Status</TableHead>
          <TableHead numeric>Files changed</TableHead>
          <TableHead numeric sort="descending">Duration (s)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {jobs.map(job => (
          <TableRow key={job.id} selected={job.id === 'docs'}>
            <TableHead scope="row">{job.name}</TableHead>
            <TableCell><StatusBadge status={job.status} label={job.label} /></TableCell>
            <TableCell numeric mono>{job.files}</TableCell>
            <TableCell numeric mono>{job.duration}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
