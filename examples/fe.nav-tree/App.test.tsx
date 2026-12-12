// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App.js'

afterEach(cleanup)

it('expands the active branch, keeps collapsed group counts quiet, and switches pages', () => {
  render(<App />)
  const nav = screen.getByRole('navigation', { name: 'Documentation sections' })
  expect(nav).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Field' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('heading', { name: 'Field' })).toBeTruthy()

  const workspaceSummary = screen.getByText('Workspace').closest('summary')!
  expect((workspaceSummary.closest('details') as HTMLDetailsElement).open).toBe(false)
  expect(workspaceSummary.getAttribute('data-count')).toBe('2')

  fireEvent.click(workspaceSummary)
  expect((workspaceSummary.closest('details') as HTMLDetailsElement).open).toBe(true)

  fireEvent.click(screen.getByRole('link', { name: 'NavTree' }))
  expect(screen.getByRole('link', { name: 'NavTree' }).getAttribute('aria-current')).toBe('page')
  expect(screen.getByRole('heading', { name: 'NavTree' })).toBeTruthy()
})
