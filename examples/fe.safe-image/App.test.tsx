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
})
