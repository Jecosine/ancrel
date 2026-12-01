// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import App from './App.js'

afterEach(cleanup)

it('identifies document visibility and format with readable labels', () => {
  render(<App />)
  expect(screen.getByText('Internal').dataset).toMatchObject({ tone: 'accent', variant: 'soft' })
  expect(screen.getByText('Markdown').dataset).toMatchObject({ tone: 'neutral', variant: 'outline' })
})
