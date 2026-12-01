import type { ReactNode } from 'react'

export interface DataTableColumn<Row> {
  id: string
  header: ReactNode
  cell(row: Row): ReactNode
}

/** pageIndex starts at zero. */
export interface PaginationState {
  pageIndex: number
  pageSize: number
}

export interface DataTableProps<Row> {
  label: string
  columns: readonly DataTableColumn<Row>[]
  rows: readonly Row[]
  rowKey(row: Row): string
  pagination?: PaginationState
  totalRows?: number
  onPaginationChange?(pagination: PaginationState): void
  selectedKeys?: readonly string[]
  onSelectionChange?(keys: readonly string[]): void
  emptyState?: ReactNode
  className?: string
}

export interface StaleSafeLoader<Query, Result> {
  /** Superseded and cancelled loads resolve to undefined. */
  load(query: Query): Promise<Result | undefined>
  cancel(): void
}
