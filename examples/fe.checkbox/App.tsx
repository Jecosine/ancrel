'use client'

import { useState } from 'react'
import { Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const files = [
  { id: 'notes', name: 'Release notes', pages: 12 },
  { id: 'changelog', name: 'Changelog', pages: 4 },
  { id: 'migration', name: 'Migration guide', pages: 9 },
]

export default function App() {
  const [selected, setSelected] = useState<string[]>(['notes'])
  const summary: boolean | 'mixed' = selected.length === files.length ? true : selected.length ? 'mixed' : false

  return (
    <section aria-label="Export selection">
      <Table aria-label="Files to export">
        <TableHeader>
          <TableRow>
            <TableHead>
              <Checkbox checked={summary} aria-label="Select all files"
                onCheckedChange={next => setSelected(next ? files.map(file => file.id) : [])} />
            </TableHead>
            <TableHead>File</TableHead>
            <TableHead numeric>Pages</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {files.map(file => (
            <TableRow key={file.id} selected={selected.includes(file.id)}>
              <TableCell>
                <Checkbox checked={selected.includes(file.id)} aria-label={'Select ' + file.name}
                  onCheckedChange={next => setSelected(current => next
                    ? [...current, file.id]
                    : current.filter(id => id !== file.id))} />
              </TableCell>
              <TableCell>{file.name}</TableCell>
              <TableCell numeric>{file.pages}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p role="status">{selected.length} of {files.length} files selected</p>
    </section>
  )
}
