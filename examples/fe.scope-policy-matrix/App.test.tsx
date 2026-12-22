// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

function selectFor(path: string) {
  return screen.getByRole('combobox', { name: `${path} · Tier` }) as HTMLSelectElement
}

it('edits overrides, resets them and filters the resolution list', () => {
  render(<App />)
  const table = screen.getByRole('table', { name: 'Notification policies' })
  expect(within(table).getByText('Atlas console')).toBeTruthy()
  expect(selectFor('Local host / Atlas console / Build triage').value).toBe('all')
  expect(selectFor('Local host / Atlas console / Release planning').value).toBe('attention')
  expect(selectFor('Local host / Docs site').value).toBe('chime')

  // Unsubscribing an inherited scope creates an explicit override.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Local host / Docs site · Subscribe' }))
  expect(within(screen.getByText('Docs site').closest('tr')!).getByText('Override')).toBeTruthy()
  expect(selectFor('Local host / Docs site').disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Reset to inherited: Local host / Docs site' }))
  expect(within(screen.getByText('Docs site').closest('tr')!).queryByText('Override')).toBeNull()
  expect(selectFor('Local host / Docs site').value).toBe('chime')

  // Pausing the default cascades only to inherited scopes.
  fireEvent.click(screen.getByRole('checkbox', { name: 'Pause default' }))
  expect(selectFor('Local host / Docs site').disabled).toBe(true)
  expect(selectFor('Local host / Atlas console / Release planning').value).toBe('attention')
  expect((screen.getByRole('checkbox', { name: 'Local host / Atlas console / Release planning · Subscribe' }) as HTMLInputElement).checked).toBe(true)

  // Event-type filter narrows the resolution preview.
  const resolutions = screen.getByRole('region', { name: 'Recent events and resolved policy' })
  expect(within(resolutions).getAllByRole('listitem')).toHaveLength(4)
  fireEvent.click(screen.getByRole('button', { name: 'Decision' }))
  expect(within(resolutions).getAllByRole('listitem')).toHaveLength(1)
  expect(within(resolutions).getByText('Two release notes need approval')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Error' }))
  expect(within(resolutions).getAllByRole('listitem')).toHaveLength(1)
  expect(within(resolutions).getByText('Two tests failed in the nightly run')).toBeTruthy()

  // Collapse all hides descendant rows; switching to Sidebar renders the compact list.
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }))
  expect(screen.getByText('Release planning').closest('tr')!.hidden).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Sidebar' }))
  expect(screen.queryByRole('table')).toBeNull()
  expect(screen.getByRole('list', { name: 'Notification policies' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
  expect(screen.getByText('Release planning')).toBeTruthy()
})
