// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the safe-image example through the public package', () => {
  render(<App />)
  const image = screen.getByRole('img', { name: 'Mountain silhouette' })
  expect(image.tagName).toBe('IMG')
  fireEvent.error(image)
  expect(screen.getByRole('img', { name: 'Mountain silhouette' }).textContent).toBe('Mountain silhouette')
  fireEvent.click(screen.getByRole('button', { name: 'Point at a missing source' }))
  const missing = screen.getByRole('img', { name: 'Mountain silhouette' })
  expect(missing.tagName).toBe('IMG')
  expect(missing.getAttribute('src')).toContain('example.invalid')
  fireEvent.error(missing)
  expect(screen.getByRole('img', { name: 'Mountain silhouette' }).tagName).toBe('SPAN')
  fireEvent.click(screen.getByRole('button', { name: 'Restore the original source' }))
  expect(screen.getByRole('img', { name: 'Mountain silhouette' }).tagName).toBe('IMG')
})
