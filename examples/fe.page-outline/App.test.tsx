// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('moves focus to each linked heading and marks its location', () => {
  render(<App />)
  const links = screen.getAllByRole('link')
  expect(links[1].dataset.level).toBe('3')
  for (const link of links) {
    fireEvent.click(link)
    expect(screen.getByRole('link', { current: 'location' })).toBe(link)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: link.textContent! }))
    expect(link.getAttribute('href')).toBe('#' + document.activeElement!.id)
  }
})
