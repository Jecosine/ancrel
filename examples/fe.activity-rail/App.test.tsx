// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import App from './App.js'

it('selects a page from the rail', () => {
  const view = render(<App />)
  const overview = view.getByRole('button', { name: 'Overview' })
  const updates = view.getByRole('button', { name: 'Updates (121)' })
  fireEvent.keyDown(overview, { key: 'ArrowDown' })
  expect(document.activeElement).toBe(updates)
  fireEvent.keyDown(updates, { key: 'Enter' })
  expect(updates.getAttribute('aria-current')).toBe('page')
  expect(overview.hasAttribute('aria-current')).toBe(false)
})
