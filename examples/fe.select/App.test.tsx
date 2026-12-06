// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('exercises the select example through the public package', () => {
  render(<App />)
  const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Paper size' })
  expect(select.value).toBe('')
  expect(screen.getByRole<HTMLOptionElement>('option', { name: 'Legal' }).disabled).toBe(true)
  fireEvent.change(select, { target: { value: 'letter' } })
  expect(select.value).toBe('letter')
  expect(select.validity.valid).toBe(true)
})

it('keeps grouped options addressable and leaves the print option independent', () => {
  render(<App />)
  const tray = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Paper tray' })
  expect(tray.value).toBe('tray-2')
  expect(screen.getByRole('group', { name: 'Optional feeder' })).toBeTruthy()
  fireEvent.change(tray, { target: { value: 'tray-3' } })
  expect(tray.value).toBe('tray-3')
  const duplex = screen.getByRole<HTMLInputElement>('checkbox', { name: 'Double-sided' })
  expect(duplex.checked).toBe(false)
  fireEvent.click(screen.getByText('Double-sided'))
  expect(duplex.checked).toBe(true)
})
