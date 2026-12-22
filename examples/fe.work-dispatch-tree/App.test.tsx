// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('switches between the trace workbench, detailed tree and compact sidebar', () => {
  render(<App />)
  const trace = screen.getByRole('tree', { name: 'Execution trace tree' })
  expect(within(trace).getByRole('treeitem', { name: /Plan release notes/ })).toBeTruthy()
  expect(screen.getByText('Primary pass')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Execution trace timeline' })).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Sidebar' }))
  const sidebar = screen.getByRole('tree', { name: 'Agent dispatch' })
  expect(within(sidebar).getByText('Reading changed files in packages/ui')).toBeTruthy()
  expect(within(sidebar).getByText('Awaiting approval for 2 changes')).toBeTruthy()
  expect(within(sidebar).queryByText('Draft summary sections')).toBeNull()
  fireEvent.click(within(sidebar).getAllByRole('button', { name: 'Details' })[0])
  expect(screen.getByText('Opened details for task-plan')).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Detailed tree' }))
  const detailed = screen.getByRole('tree', { name: 'Agent dispatch detailed' })
  expect(within(detailed).getByText('Search changed files')).toBeTruthy()
  expect(within(detailed).getByText('Read split sources')).toBeTruthy()
  expect(within(detailed).getByText('1.6s')).toBeTruthy()
})
