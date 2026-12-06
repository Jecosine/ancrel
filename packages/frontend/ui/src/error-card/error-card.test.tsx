import { createRef } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ErrorCard } from './index.js'

afterEach(cleanup)

it('announces the title alone with default danger styling', () => {
  const ref = createRef<HTMLDivElement>()
  render(<ErrorCard title="Page unavailable" ref={ref} className="layout" />)
  const alert = screen.getByRole('alert', { name: 'Page unavailable' })
  expect(ref.current).toBe(alert)
  expect(alert.textContent).toBe('Page unavailable')
  expect(alert.getAttribute('data-tone')).toBe('danger')
  expect(alert.classList.contains('layout')).toBe(true)
  expect(within(alert).queryByRole('button')).toBeNull()
})

it('renders rich title, code and detail, leaving the action to its caller', () => {
  const choose = vi.fn()
  render(<ErrorCard title={<strong>Copy unavailable</strong>} tone="warning" code="E_COPY"
    detail={<p>Choose a different file.</p>} actions={<button onClick={choose}>Choose file</button>} />)
  const alert = screen.getByRole('alert', { name: 'Copy unavailable' })
  expect(alert.getAttribute('data-tone')).toBe('warning')
  expect(within(alert).getByText('E_COPY').classList.contains('ac-ErrorCardCode')).toBe(true)
  expect(within(alert).getByText('Choose a different file.')).toBeTruthy()
  fireEvent.click(within(alert).getByRole('button', { name: 'Choose file' }))
  expect(choose).toHaveBeenCalledTimes(1)
})

it('updates a message and removes obsolete slots without retaining prior actions', () => {
  const { rerender } = render(<ErrorCard title="Missing page" code="E_PAGE" detail="Try again later."
    actions={<button>Choose page</button>} />)
  rerender(<ErrorCard title="Read only" tone="warning" />)
  expect(screen.getByRole('alert', { name: 'Read only' }).textContent).toBe('Read only')
  expect(screen.queryByText('E_PAGE')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

it('keeps a notice tone instead of folding it into danger', () => {
  render(<ErrorCard title="Upload queued" tone="info" code="E_QUEUE" />)
  const notice = screen.getByRole('status', { name: 'Upload queued' })
  expect(notice.getAttribute('data-tone')).toBe('info')
  expect(within(notice).getByText('E_QUEUE').getAttribute('data-tone')).toBe('info')
})

it('passes every tone through to the card', () => {
  for (const tone of ['neutral', 'accent', 'success', 'info', 'warning', 'danger'] as const) {
    const { unmount } = render(<ErrorCard title={`${tone} notice`} tone={tone} />)
    const card = screen.getByRole(tone === 'danger' || tone === 'warning' ? 'alert' : 'status')
    expect(card.getAttribute('data-tone')).toBe(tone)
    unmount()
  }
})
