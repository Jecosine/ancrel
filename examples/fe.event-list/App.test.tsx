// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the event-list example', async () => {
  const view = render(<App />)
  expect(view.getByText('Run started for build #1282')).toBeTruthy()
  expect(view.getByRole('button', { name: 'Oldest first' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(view.getByRole('button', { name: 'Receive batch' }))
  expect(await view.findByText('src/split/widths.ts · +6 −2')).toBeTruthy()
  expect(view.queryByText('Not yet available')).toBeNull()
  expect(view.getByText('Reading the build log.')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Newest first' }))
  expect(view.getByRole('button', { name: 'Newest first' }).getAttribute('aria-pressed')).toBe('true')
  const items = view.getAllByRole('listitem')
  expect(items[0].textContent).toContain('tool:write')
  expect(items[0].textContent).toContain('#6')
  expect(items[items.length - 1].textContent).toContain('Run started for build #1282')
})
