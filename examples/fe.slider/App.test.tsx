// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('keeps the two previews in sync when the accent changes', () => {
  const { container } = render(<App />)
  const sliders = screen.getAllByRole('slider', { name: '语速' })
  fireEvent.change(sliders[0], { target: { value: '1.15' } })
  expect(screen.getAllByRole<HTMLInputElement>('slider', { name: '音量' }).every(el => el.disabled)).toBe(true)
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'rose' } })
  expect(container.querySelector('[data-accent="rose"]')).toBeTruthy()
  expect(sliders.map(el => el.getAttribute('aria-valuetext'))).toEqual(['1.15×', '1.15×'])
})
