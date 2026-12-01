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
