// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('copies the displayed command including the selected reporter', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  render(<App />)
  expect(screen.getByText('pnpm test')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Verbose' }))
  const command = screen.getByText('pnpm test --reporter=verbose')
  fireEvent.click(screen.getByRole('button', { name: 'Copy command' }))
  expect(await screen.findByText('Copied')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith(command.textContent)
})

it('keeps the text available when clipboard access fails', async () => {
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('Denied')) } })
  render(<App />)
  fireEvent.click(screen.getByText('Copy command'))
  expect(await screen.findByText('Copy failed')).toBeTruthy()
  expect(screen.getByText('pnpm test')).toBeTruthy()
})
