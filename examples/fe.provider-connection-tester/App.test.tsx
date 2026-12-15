// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('renders an interactive example', async () => {
  render(<App />)
  expect(await screen.findByRole('button', { name: /Test connection/ })).toBeTruthy()
})
