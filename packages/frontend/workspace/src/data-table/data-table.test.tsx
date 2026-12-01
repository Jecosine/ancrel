// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, within } from '@testing-library/react'
import { LoadingState } from '@ancrel/ui'
import { DataTable, type DataTableColumn } from './index.js'

afterEach(cleanup)

interface DeploymentRow { sha: string; target: { region: string } }
interface IncidentRow { ticket: number; alerts: readonly string[] }
const deployments: DeploymentRow[] = [
  { sha: 'aa', target: { region: 'East' } }, { sha: 'bb', target: { region: 'West' } },
]
const columns: DataTableColumn<DeploymentRow>[] = [{ id: 'region', header: 'Region', cell: row => row.target.region }]

it('renders unrelated entity models through their own key and cell adapters', () => {
  const incidents: IncidentRow[] = [{ ticket: 27, alerts: ['Disk', 'Memory'] }]
  const view = render(<>
    <DataTable label="Deployments" rows={deployments} columns={columns} rowKey={row => row.sha} />
    <DataTable label="Incidents" rows={incidents} rowKey={row => String(row.ticket)}
      columns={[{ id: 'alerts', header: 'Alerts', cell: row => <strong>{row.alerts.join(', ')}</strong> }]} />
  </>)
  const first = within(view.getByRole('table', { name: 'Deployments' }))
  const second = within(view.getByRole('table', { name: 'Incidents' }))
  expect(first.getAllByRole('cell').map(node => node.textContent)).toEqual(['East', 'West'])
  expect(second.getByRole('cell').textContent).toBe('Disk, Memory')
  expect(view.queryByRole('checkbox')).toBeNull()
})

it('updates page selection from mixed to all to none, preserving off-page keys', () => {
  function Selectable() {
    const [keys, setKeys] = useState<readonly string[]>(['off-page', 'aa'])
    return <>
      <DataTable label="Deployments" rows={deployments} columns={columns} rowKey={row => row.sha}
        selectedKeys={keys} onSelectionChange={setKeys} />
      <output>{keys.join(',')}</output>
    </>
  }
  const view = render(<Selectable />)
  const page = view.getByRole('checkbox', { name: 'Select page' }) as HTMLInputElement
  expect(page.indeterminate).toBe(true)
  expect(page.getAttribute('aria-checked')).toBe('mixed')
  fireEvent.click(page)
  expect(page.checked).toBe(true)
  expect(view.getByRole('status').textContent).toBe('off-page,aa,bb')
  fireEvent.click(page)
  expect(page.checked || page.indeterminate).toBe(false)
  expect(view.getByRole('status').textContent).toBe('off-page')
  fireEvent.click(view.getByRole('checkbox', { name: 'Select bb' }))
  expect(page.indeterminate).toBe(true)
  expect(view.getByRole('status').textContent).toBe('off-page,bb')
})

it('renders a supplied page and requests zero-based pages of the same size', () => {
  const update = vi.fn()
  const props = { label: 'Results', rows: deployments, columns, rowKey: (row: DeploymentRow) => row.sha,
    totalRows: 5, onPaginationChange: update }
  const view = render(<DataTable {...props} pagination={{ pageIndex: 0, pageSize: 2 }} />)
  expect((view.getByText('Previous').closest('button') as HTMLButtonElement).disabled).toBe(true)
  expect(view.getByText('Page 1 of 3')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Next' }))
  expect(update).toHaveBeenLastCalledWith({ pageIndex: 1, pageSize: 2 })
  expect(view.getByText('Page 1 of 3')).toBeTruthy()
  view.rerender(<DataTable {...props} pagination={{ pageIndex: 2, pageSize: 2 }} />)
  expect((view.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(view.getByRole('button', { name: 'Previous' }))
  expect(update).toHaveBeenLastCalledWith({ pageIndex: 1, pageSize: 2 })
  view.rerender(<DataTable {...props} totalRows={undefined} rows={deployments.slice(0, 1)}
    pagination={{ pageIndex: 1, pageSize: 2 }} />)
  expect(view.getByText('Page 2')).toBeTruthy()
  expect((view.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
})

it('renders empty and loading content inside the table and disables unavailable controls', () => {
  const props = { label: 'Results', rows: [], columns, rowKey: (row: DeploymentRow) => row.sha, selectedKeys: [],
    pagination: { pageIndex: 0, pageSize: 4 }, totalRows: 0 }
  const view = render(<DataTable {...props} />)
  expect(view.getByRole('cell').textContent).toBe('No rows')
  expect(view.getByRole('cell').getAttribute('colspan')).toBe('2')
  expect((view.getByRole('checkbox') as HTMLInputElement).disabled).toBe(true)
  expect((view.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(true)
  view.rerender(<DataTable {...props} emptyState={<LoadingState label="Fetching rows" />} />)
  expect(view.getByRole('status').textContent).toBe('Fetching rows')
  view.rerender(<DataTable {...props} rows={deployments} selectedKeys={['aa']} />)
  expect((view.getByRole('checkbox', { name: 'Select aa' }) as HTMLInputElement).disabled).toBe(true)
})

it('shows a loading row for a suspended cell renderer', () => {
  const pending = new Promise<never>(() => {})
  const view = render(<DataTable label="Results" rows={deployments} rowKey={row => row.sha}
    columns={[{ id: 'info', header: 'Info', cell: () => { throw pending } }]} />)
  expect(view.getByRole('status').textContent).toBe('Loading rows')
})
