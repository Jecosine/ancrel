// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(() => { cleanup(); localStorage.clear() })

it('remembers the contents width and resets notes independently', () => {
  const view = render(<App />)
  const separator = (name: string) => screen.getByRole('separator', { name })
  const contents = separator('Resize contents')
  fireEvent.keyDown(contents, { key: 'ArrowRight', shiftKey: true })
  expect(contents.getAttribute('aria-valuenow')).toBe('288')
  expect(separator('Resize notes').getAttribute('aria-valuenow')).toBe('280')
  view.unmount()
  render(<App />)
  expect(separator('Resize contents').getAttribute('aria-valuenow')).toBe('288')
  const notes = separator('Resize notes')
  fireEvent.keyDown(notes, { key: 'ArrowLeft' })
  expect(notes.getAttribute('aria-valuenow')).toBe('296')
  fireEvent.doubleClick(notes)
  expect(notes.getAttribute('aria-valuenow')).toBe('280')
})
