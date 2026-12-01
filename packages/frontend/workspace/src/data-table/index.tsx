import type * as React from 'react'
import type { DataTableProps, StaleSafeLoader } from './types.js'

export type * from './types.js'

export function DataTable<Row>(props: DataTableProps<Row>): React.ReactElement | null
export function DataTable() {
  return null
}

export function createStaleSafeLoader<Query, Result>(
  load: (query: Query, signal: AbortSignal) => Promise<Result>,
  options?: { debounceMs?: number },
): StaleSafeLoader<Query, Result>
export function createStaleSafeLoader(): never {
  throw new Error('Stale-safe loading is pending implementation')
}
