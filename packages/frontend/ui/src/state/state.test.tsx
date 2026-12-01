import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { EmptyState, LoadingState } from './index.js'

afterEach(cleanup)

it('renders optional empty-state content and an actionable control', () => {
  const action = vi.fn()
  const ref = createRef<HTMLDivElement>()
  const { rerender } = render(<EmptyState ref={ref} title="No files" description="Add a file to begin"
    icon="◇" action={<button onClick={action}>Add file</button>} />)
  expect(ref.current?.dataset.ac).toBe('EmptyState')
  expect(screen.getByText('◇').getAttribute('aria-hidden')).toBe('true')
  expect(screen.getByText('Add a file to begin')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Add file' }))
  expect(action).toHaveBeenCalledOnce()
  rerender(<EmptyState title="No files" />)
  expect(ref.current).toBeNull()
  expect(screen.getByText('No files').parentElement?.textContent).toBe('No files')
})

it('keeps the visible status label independent of the decorative spinner', () => {
  const { rerender } = render(<LoadingState label="Loading files" inline />)
  const status = screen.getByRole('status')
  expect(status.textContent).toBe('Loading files')
  expect(status.getAttribute('aria-live')).toBe('polite')
  expect(status.dataset.inline).toBe('true')
  expect(status.querySelector('[aria-hidden="true"]')?.textContent).toBe('')
  rerender(<LoadingState label="Loading more" />)
  expect(status.textContent).toBe('Loading more')
  expect(status.hasAttribute('data-inline')).toBe(false)
})
