import * as React from 'react'
import {
  Button, Checkbox, EmptyState, LoadingState, Table, TableBody, TableCell,
  TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import type { DataTableColumn, DataTableProps } from './types.js'

export type * from './types.js'
export { createStaleSafeLoader } from './loader.js'

function RowCell<Row>({ column, row }: { column: DataTableColumn<Row>; row: Row }) {
  return <TableCell>{column.cell(row)}</TableCell>
}

export function DataTable<Row>(props: DataTableProps<Row>): React.ReactElement | null {
  const {
    rows, columns, rowKey, selectedKeys, onSelectionChange, pagination, totalRows,
    onPaginationChange, label, emptyState, className,
  } = props
  const selected = new Set(selectedKeys)
  const selectable = selectedKeys !== undefined || onSelectionChange !== undefined
  const keys = rows.map(rowKey)
  const selectedCount = keys.filter(key => selected.has(key)).length
  const allSelected = keys.length > 0 && selectedCount === keys.length
  const columnCount = Math.max(1, columns.length + Number(selectable))

  function select(keysToChange: readonly string[], checked: boolean) {
    const next = new Set(selected)
    for (const key of keysToChange) {
      if (checked) next.add(key)
      else next.delete(key)
    }
    onSelectionChange?.([...next])
  }

  const pageCount = pagination && totalRows !== undefined
    ? Math.max(1, Math.ceil(totalRows / pagination.pageSize)) : undefined
  const hasNext = pagination && (pageCount === undefined
    ? rows.length >= pagination.pageSize : pagination.pageIndex + 1 < pageCount)

  return <div data-ac="DataTable" className={['ac-DataTable', className].filter(Boolean).join(' ')}>
    <div className="ac-DataTable-scroll" role="region" aria-label={label} tabIndex={0}>
      <Table aria-label={label}>
        <TableHeader><TableRow>
          {selectable && <TableHead><Checkbox aria-label="Select page" disabled={!keys.length || !onSelectionChange}
            checked={selectedCount > 0 && !allSelected ? 'mixed' : allSelected}
            onCheckedChange={checked => select(keys, checked)} /></TableHead>}
          {columns.map(column => <TableHead key={column.id}>{column.header}</TableHead>)}
        </TableRow></TableHeader>
        <TableBody>
          <React.Suspense fallback={<TableRow><TableCell colSpan={columnCount}>
            <LoadingState label="Loading rows" />
          </TableCell></TableRow>}>
            {rows.map((row, index) => {
              const key = keys[index]
              return <TableRow key={key} selected={selectable ? selected.has(key) : undefined}>
                {selectable && <TableCell><Checkbox aria-label={`Select ${key}`}
                  checked={selected.has(key)} disabled={!onSelectionChange}
                  onCheckedChange={checked => select([key], checked)} /></TableCell>}
                {columns.map(column => <RowCell key={column.id} column={column} row={row} />)}
              </TableRow>
            })}
            {rows.length === 0 && <TableRow><TableCell colSpan={columnCount}>
              {emptyState ?? <EmptyState title="No rows" />}
            </TableCell></TableRow>}
          </React.Suspense>
        </TableBody>
      </Table>
    </div>
    {pagination && <nav className="ac-DataTable-pagination" aria-label={`${label} pagination`}>
      <Button size="sm" disabled={!onPaginationChange || pagination.pageIndex <= 0}
        onClick={() => onPaginationChange?.({ ...pagination, pageIndex: pagination.pageIndex - 1 })}>
        Previous
      </Button>
      <span>Page {pagination.pageIndex + 1}{pageCount !== undefined && ` of ${pageCount}`}</span>
      <Button size="sm" disabled={!onPaginationChange || !hasNext}
        onClick={() => onPaginationChange?.({ ...pagination, pageIndex: pagination.pageIndex + 1 })}>
        Next
      </Button>
    </nav>}
  </div>
}
