import * as React from 'react'
import type { TableProps, TableRowProps, TableHeadProps, TableCellProps } from './types.js'

const classes = (base: string, extra?: string) => extra ? base + ' ' + extra : base

export const Table = React.forwardRef<HTMLTableElement, TableProps>(
  ({ caption, stickyHeader, className, children, ...props }, ref) => (
    <table {...props} ref={ref} data-ac="Table" className={classes('ac-Table', className)}
      data-sticky-header={stickyHeader}>
      {caption != null && <caption className="ac-TableCaption">{caption}</caption>}
      {children}
    </table>
  ),
)
Table.displayName = 'Table'

const TableHeaderWithRef = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <thead {...props} ref={ref} className={classes('ac-TableHeader', className)} data-ac="TableHeader" />,
)
TableHeaderWithRef.displayName = 'TableHeader'
export const TableHeader = TableHeaderWithRef as (
  p: React.HTMLAttributes<HTMLTableSectionElement>,
) => React.JSX.Element

const TableBodyWithRef = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <tbody {...props} ref={ref} className={classes('ac-TableBody', className)} data-ac="TableBody" />,
)
TableBodyWithRef.displayName = 'TableBody'
export const TableBody = TableBodyWithRef as (
  p: React.HTMLAttributes<HTMLTableSectionElement>,
) => React.JSX.Element

export const TableRow = React.forwardRef<HTMLTableRowElement, TableRowProps>(
  ({ selected, className, ...props }, ref) => (
    <tr {...props} ref={ref} className={classes('ac-TableRow', className)} data-ac="TableRow"
      data-selected={selected} aria-selected={selected ?? props['aria-selected']} />
  ),
)
TableRow.displayName = 'TableRow'

export const TableHead = React.forwardRef<HTMLTableCellElement, TableHeadProps>(
  ({ sort, numeric, scope = 'col', className, ...props }, ref) => (
    <th {...props} ref={ref} className={classes('ac-TableHead', className)} data-ac="TableHead"
      scope={scope} aria-sort={sort ?? props['aria-sort']} data-numeric={numeric} />
  ),
)
TableHead.displayName = 'TableHead'

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(
  ({ numeric, mono, className, ...props }, ref) => (
    <td {...props} ref={ref} className={classes('ac-TableCell', className)} data-ac="TableCell"
      data-numeric={numeric} data-mono={mono} />
  ),
)
TableCell.displayName = 'TableCell'
