'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Field, FieldGroup, Stack, Badge, Button, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TextInput } from '@ancrel/ui'
import type { RegistryItem } from '@ancrel/catalog'
import { Stability } from '../content/ReferenceControls'
import { docHref } from '@/lib/paths'

const facets = ['layer', 'kind', 'language', 'stability', 'owner'] as const
type Key = typeof facets[number] | 'q'
type Filters = Partial<Record<Key, string>>
export type CatalogRow = Pick<RegistryItem, typeof facets[number] | 'id' | 'summary'> & { name: string; symbols: string; slug: string }
const Catalog = createContext<{ rows: CatalogRow[]; filters: Filters; change: (key?: Key, value?: string) => void } | null>(null)
function readFilters() {
  const params = new URLSearchParams(location.search)
  return Object.fromEntries([...facets, 'q'].filter(key => params.has(key)).map(key => [key, params.get(key)!]))
}
export function CatalogProvider({ rows, children }: { rows: CatalogRow[]; children: ReactNode }) {
  const [filters, setFilters] = useState<Filters>({})
  useEffect(() => {
    const sync = () => setFilters(readFilters())
    sync()
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])
  function change(key?: Key, value = '') {
    const url = new URL(location.href)
    if (!key) for (const field of [...facets, 'q']) url.searchParams.delete(field)
    else if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
    history.replaceState(history.state, '', url)
    setFilters(readFilters())
  }
  return <Catalog.Provider value={{ rows, filters, change }}>{children}</Catalog.Provider>
}
export function CatalogFilters() {
  const { rows, filters, change } = useContext(Catalog)!
  return <Stack gap="snug" className="ac-docs-filters"><h2 className="ac-docs-label">Catalog filters</h2>
    <Field label="Find an item"><TextInput type="search" value={filters.q ?? ''} onChange={e => change('q', e.target.value)} placeholder="Name or purpose" /></Field>
    <FieldGroup gap="snug">
      {facets.map(key => <Field key={key} label={key}><Select size="sm" value={filters[key] ?? ''} onChange={e => change(key, e.target.value)}
        options={[{ label: 'All', value: '' }, ...[...new Set(rows.map(row => row[key]))].sort().map(value => ({ label: value, value }))]} /></Field>)}
    </FieldGroup>
    <Button size="sm" variant="secondary" onClick={() => change()}>Clear filters</Button>
  </Stack>
}
export function CatalogTable() {
  const { rows, filters } = useContext(Catalog)!
  const query = filters.q?.trim().toLowerCase() ?? ''
  const matches = rows.filter(row => facets.every(key => !filters[key] || row[key] === filters[key]) &&
    [row.id, row.name, row.summary, row.symbols].join(' ').toLowerCase().includes(query))
  return <><p className="ac-docs-count" role="status">{matches.length} of {rows.length} items</p>
    <div className="ac-docs-table-scroll"><Table aria-label="Catalog items"><TableHeader><TableRow>
      <TableHead>Item</TableHead><TableHead className="ac-docs-facet">Kind</TableHead><TableHead className="ac-docs-facet">Stability</TableHead>
    </TableRow></TableHeader><TableBody>{matches.map(row => <TableRow key={row.id}><TableCell>
      <a href={docHref(row.slug)}>{row.name}</a><small>{row.summary}</small>
      <div className="ac-docs-card-tags"><Badge variant="outline">{row.kind}</Badge><Stability value={row.stability} /></div>
      </TableCell><TableCell className="ac-docs-facet"><Badge variant="outline">{row.kind}</Badge></TableCell>
      <TableCell className="ac-docs-facet"><Stability value={row.stability} /></TableCell></TableRow>)}
      {!matches.length && <TableRow><TableCell colSpan={3}>No items match these filters.</TableCell></TableRow>}
    </TableBody></Table></div></>
}
