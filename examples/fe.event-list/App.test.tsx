// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('runs the event-list example', async () => {
  const view = render(<App />)
  expect(view.getByText('Ready')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Receive batch' }))
  expect(await view.findByText('Complete')).toBeTruthy()
  expect(view.queryByText('Not yet available')).toBeNull()
  fireEvent.click(view.getByRole('button', { name: 'Newest first' }))
  expect(view.getAllByRole('listitem')[0].textContent).toContain('tool:read #4')
  expect(view.getAllByRole('listitem')[2].textContent).toContain('Ready')
})
