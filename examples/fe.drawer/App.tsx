'use client'

import { useState } from 'react'
import {
  Button, Drawer, StatusBadge,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

interface FileReview {
  path: string
  status: 'success' | 'warning' | 'danger'
  label: string
  added: number
  removed: number
}

const files: FileReview[] = [
  { path: 'src/tabs/tabs.css', status: 'success', label: 'Reviewed', added: 42, removed: 18 },
  { path: 'src/table/table.css', status: 'success', label: 'Reviewed', added: 50, removed: 21 },
  { path: 'src/dialog/dialog.css', status: 'success', label: 'Reviewed', added: 10, removed: 4 },
  { path: 'src/drawer/drawer.css', status: 'success', label: 'Reviewed', added: 11, removed: 3 },
  { path: 'src/popover/popover.css', status: 'warning', label: 'Needs a second look', added: 4, removed: 2 },
  { path: 'src/tooltip/tooltip.css', status: 'success', label: 'Reviewed', added: 6, removed: 1 },
  { path: 'src/toast/toast.css', status: 'success', label: 'Reviewed', added: 42, removed: 12 },
  { path: 'src/overlay/overlay.css', status: 'danger', label: 'Blocked', added: 22, removed: 9 },
  { path: 'src/disclosure/disclosure.css', status: 'success', label: 'Reviewed', added: 27, removed: 6 },
  { path: 'src/button/button.css', status: 'warning', label: 'Needs a second look', added: 122, removed: 48 },
]

export default function App() {
  const [side, setSide] = useState<'left' | 'right' | 'bottom' | null>(null)
  return <>
    <Button onClick={() => setSide('left')}>Review from the left</Button>
    <Button onClick={() => setSide('right')}>Review from the right</Button>
    <Button onClick={() => setSide('bottom')}>Review from the bottom</Button>
    <Drawer closeLabel="Close file review" open={side !== null} side={side ?? 'right'} onOpenChange={() => setSide(null)}
      title="Review changed files"
      description="Read the diff summary before approving the release."
      footer={<>
        <Button variant="ghost" onClick={() => setSide(null)}>Request changes</Button>
        <Button variant="primary" onClick={() => setSide(null)}>Approve release</Button>
      </>}>
      <Table caption="Files in this release">
        <TableHeader>
          <TableRow>
            <TableHead>File</TableHead>
            <TableHead>Review</TableHead>
            <TableHead numeric>Added</TableHead>
            <TableHead numeric>Removed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {files.map(file => (
            <TableRow key={file.path}>
              <TableHead scope="row">{file.path}</TableHead>
              <TableCell><StatusBadge status={file.status} label={file.label} /></TableCell>
              <TableCell numeric mono>{file.added}</TableCell>
              <TableCell numeric mono>{file.removed}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Drawer>
  </>
}
