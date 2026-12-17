// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps the two previews in sync when the accent changes', () => {
  const { container } = render(<App />)
  const group = screen.getAllByRole('radiogroup')[0]
  fireEvent.keyDown(group.querySelector('[aria-checked="true"]')!, { key: 'ArrowRight' })
  expect(screen.getAllByRole<HTMLButtonElement>('radio', { name: '电话' }).every(el => el.disabled)).toBe(true)
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rose' } })
  expect(container.querySelector('[data-accent="rose"]')).toBeTruthy()
  expect(screen.getAllByRole('radio', { checked: true, name: '静音' })).toHaveLength(2)
})
