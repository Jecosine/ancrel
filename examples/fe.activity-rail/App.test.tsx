// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import App from './App.js'

afterEach(cleanup)

it('selects a page from the rail', () => {
  const view = render(<App />)
  const overview = view.getByRole('button', { name: 'Overview' })
  const deployments = view.getByRole('button', { name: 'Deployments (121)' })
  fireEvent.keyDown(overview, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(deployments)
  fireEvent.keyDown(deployments, { key: 'Enter' })
  expect(deployments.getAttribute('aria-current')).toBe('page')
  expect(overview.hasAttribute('aria-current')).toBe(false)
  expect(view.getByRole('heading', { name: 'Deployments' })).toBeTruthy()
})

it('skips the disabled destination when the focus wraps', () => {
  const view = render(<App />)
  const saved = view.getByRole('button', { name: 'Saved' })
  fireEvent.keyDown(saved, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(view.getByRole('button', { name: 'Overview' }))
  expect(view.getByRole('button', { name: 'Logs (new)' })).toBeTruthy()
})
