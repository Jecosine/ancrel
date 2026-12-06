'use client'

import { useState } from 'react'
import {
  Button, Disclosure, StatusBadge,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

interface Attempt {
  id: string
  startedAt: string
  duration: string
  status: 'danger' | 'success'
  label: string
}

interface Setting {
  name: string
  value: string
}

const attempts: Attempt[] = [
  { id: 'attempt-1', startedAt: '14:02:11', duration: '38s', status: 'danger', label: 'Failed' },
  { id: 'attempt-2', startedAt: '14:05:47', duration: '41s', status: 'danger', label: 'Failed' },
  { id: 'attempt-3', startedAt: '14:11:02', duration: '12s', status: 'success', label: 'Reverted' },
]

const settings: Setting[] = [
  { name: 'DATABASE_URL', value: 'postgres://deploy@db.internal:5432/app' },
  { name: 'MIGRATION_TIMEOUT', value: '30s' },
  { name: 'LOCK_TIMEOUT', value: '5s' },
]

export default function App() {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>Toggle attempt log</Button>
      <Disclosure summary="Migration step failed" open={open} onOpenChange={setOpen}>
        <Table caption="Migration attempts">
          <TableHeader>
            <TableRow>
              <TableHead>Attempt</TableHead>
              <TableHead>Started</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead numeric>Duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {attempts.map(attempt => (
              <TableRow key={attempt.id}>
                <TableHead scope="row">{attempt.id}</TableHead>
                <TableCell mono>{attempt.startedAt}</TableCell>
                <TableCell><StatusBadge status={attempt.status} label={attempt.label} /></TableCell>
                <TableCell numeric mono>{attempt.duration}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Disclosure summary="Connection settings">
          <Table caption="Migration environment">
            <TableHeader>
              <TableRow>
                <TableHead>Variable</TableHead>
                <TableHead>Value</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {settings.map(setting => (
                <TableRow key={setting.name}>
                  <TableHead scope="row">{setting.name}</TableHead>
                  <TableCell mono>{setting.value}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Disclosure>
        <Button variant="primary">Retry migration</Button>
      </Disclosure>
    </div>
  )
}
