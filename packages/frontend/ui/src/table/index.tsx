import * as React from 'react'
import type { TableProps, TableRowProps, TableHeadProps, TableCellProps } from './types.js'

export const Table = React.forwardRef<HTMLTableElement, TableProps>(() => null)
Table.displayName = 'Table'

const TableHeaderWithRef = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>((props, ref) => React.createElement('thead', { ...props, ref, 'data-ac': 'TableHeader' }))
TableHeaderWithRef.displayName = 'TableHeader'
export const TableHeader = TableHeaderWithRef as (
  p: React.HTMLAttributes<HTMLTableSectionElement>,
) => React.JSX.Element

const TableBodyWithRef = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>((props, ref) => React.createElement('tbody', { ...props, ref, 'data-ac': 'TableBody' }))
TableBodyWithRef.displayName = 'TableBody'
export const TableBody = TableBodyWithRef as (
  p: React.HTMLAttributes<HTMLTableSectionElement>,
) => React.JSX.Element

export const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(() => null)
TableRow.displayName = 'TableRow'

export const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(() => null)
TableHead.displayName = 'TableHead'

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(() => null)
TableCell.displayName = 'TableCell'
