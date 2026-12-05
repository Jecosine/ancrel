// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import App from './App.js'

it('finishes the streamed fraction and validates the completed expression', () => {
  const { container } = render(<App />)
  expect(container.querySelector('code')?.textContent).toBe('\\frac{1}')
  fireEvent.click(screen.getByRole('button', { name: 'Finish expression' }))
  expect(screen.getByText('Valid expression')).toBeTruthy()
  expect(container.querySelectorAll('math')).toHaveLength(3)
})
