'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Button, Checkbox, Dialog, LoadingState,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

interface PageChange {
  path: string
  change: string
}

const changes: PageChange[] = [
  { path: 'docs/frontend/tabs', change: 'Rewritten' },
  { path: 'docs/frontend/table', change: 'Rewritten' },
  { path: 'docs/frontend/toast', change: 'Rewritten' },
]

export default function App() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [deployed, setDeployed] = useState(false)
  const request = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(request.current), [])

  function deploy() {
    setBusy(true)
    // Stand-in for the deploy request. `busy` stays true until it settles.
    request.current = setTimeout(() => {
      setBusy(false)
      setOpen(false)
      setDeployed(true)
    }, 1200)
  }

  return <>
    <Button variant="primary" onClick={() => { setReviewed(false); setOpen(true) }}>Deploy to production</Button>
    {deployed && <p role="status">Release 0.4.2 is live in production.</p>}
    <Dialog open={open} onOpenChange={setOpen} busy={busy}
      title="Deploy release 0.4.2"
      description="Three component pages change in this release."
      footer={<>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="primary" disabled={!reviewed} loading={busy} loadingLabel="Deploying" onClick={deploy}>
          Deploy
        </Button>
      </>}>
      <Table caption="Changed pages">
        <TableHeader>
          <TableRow>
            <TableHead>Page</TableHead>
            <TableHead>Change</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {changes.map(change => (
            <TableRow key={change.path}>
              <TableHead scope="row">{change.path}</TableHead>
              <TableCell>{change.change}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <Checkbox label="I have reviewed the three changed pages" checked={reviewed}
        disabled={busy} onCheckedChange={setReviewed} />
      {busy && <LoadingState inline label="Deploying the release" />}
    </Dialog>
  </>
}
