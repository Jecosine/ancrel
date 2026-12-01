import { createRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './index.js'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'table.css'), 'utf8')

afterEach(cleanup)

it('keeps native table semantics, caption, column sorting and row headers', () => {
  const ref = createRef<HTMLTableElement>()
  render(<Table ref={ref} caption="Inventory" className="report">
    <TableHeader><TableRow><TableHead>Name</TableHead><TableHead numeric sort="descending">Count</TableHead></TableRow></TableHeader>
    <TableBody><TableRow selected={false}><TableHead scope="row">Books</TableHead><TableCell>5</TableCell></TableRow></TableBody>
  </Table>)
  expect(screen.getByRole('table', { name: 'Inventory' })).toBe(ref.current)
  expect(ref.current?.classList.contains('report')).toBe(true)
  expect(screen.getAllByRole('rowgroup').map(group => group.tagName)).toEqual(['THEAD', 'TBODY'])
  expect(screen.getByRole('columnheader', { name: 'Count' }).getAttribute('aria-sort')).toBe('descending')
  expect(screen.getByRole('rowheader').getAttribute('scope')).toBe('row')
  expect(screen.getByRole('columnheader', { name: 'Name' }).getAttribute('scope')).toBe('col')
  expect(screen.getByRole('cell').tagName).toBe('TD')
  expect(screen.getByRole('row', { name: 'Books 5' }).getAttribute('aria-selected')).toBe('false')
})

it('applies sticky placement, numeric and monospace type, and a selected row fill', () => {
  render(<><style>{css}</style><Table stickyHeader>
    <TableHeader><TableRow><TableHead numeric>Bytes</TableHead></TableRow></TableHeader>
    <TableBody><TableRow selected><TableCell numeric mono>10</TableCell></TableRow></TableBody>
  </Table></>)
  const header = getComputedStyle(screen.getAllByRole('rowgroup')[0])
  expect(header.position).toBe('sticky')
  expect(header.zIndex).toBe('var(--ac-sys-layer-sticky)')
  const cell = getComputedStyle(screen.getByRole('cell'))
  expect(cell.textAlign).toBe('right')
  expect(cell.fontVariantNumeric).toBe('var(--ac-sys-type-numeric)')
  expect(cell.fontFamily).toBe('var(--ac-sys-type-family-mono)')
  expect(getComputedStyle(screen.getByRole('columnheader')).textAlign).toBe('right')
  const row = screen.getByRole('row', { name: '10' })
  expect(row.getAttribute('aria-selected')).toBe('true')
  expect(getComputedStyle(row).backgroundColor).toBe('var(--ac-sys-action-selected)')
})
