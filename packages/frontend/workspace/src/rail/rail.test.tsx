import { createRef } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RailPlacement } from '../narrow.js'
import { ActivityRail } from './index.js'
import type { ActivityRailItem, ActivityRailProps } from './types.js'

afterEach(cleanup)

const items: ActivityRailItem[] = [
  { id: 'home', label: 'Home', icon: 'H' },
  { id: 'draft', label: 'Draft', icon: 'D', disabled: true },
  { id: 'inbox', label: 'Inbox', icon: 'I', badge: 117 },
  { id: 'news', label: 'News', icon: 'N', badge: 'dot' },
]

it.each(['button', 'native link', 'router link'])('roves independently of selection and activates once via %s', mode => {
  const onSelect = vi.fn()
  const renderLink: ActivityRailProps['renderLink'] = props => <a {...props} data-router="" />
  const entries = mode === 'button' ? items : items.map(item => ({ ...item, href: '#' + item.id }))
  const ref = createRef<HTMLElement>()
  render(<ActivityRail ref={ref} aria-label="Pages" selectedId="inbox" onSelect={onSelect}
    items={entries} renderLink={mode === 'router link' ? renderLink : undefined} footer={<button>Profile</button>} />)
  expect(screen.getByRole('navigation', { name: 'Pages' })).toBe(ref.current)
  expect(ref.current?.dataset.ac).toBe('ActivityRail')
  const role = mode === 'button' ? 'button' : 'link'
  const inbox = screen.getByRole(role, { name: 'Inbox (117)' })
  const home = screen.getByRole(role, { name: 'Home' })
  const news = screen.getByRole(role, { name: 'News (new)' })
  expect(screen.getByText('99+')).toBeTruthy()
  expect(inbox.hasAttribute('data-router')).toBe(mode === 'router link')
  expect(inbox.getAttribute('aria-current')).toBe('page')
  expect(inbox.tabIndex).toBe(0)
  const draft = screen.getByRole('button', { name: 'Draft' })
  expect(draft.tabIndex).toBe(-1)
  fireEvent.click(draft)
  const steps: [HTMLElement, string, HTMLElement][] = [
    [inbox, 'ArrowUp', home], [home, 'ArrowUp', news], [news, 'ArrowDown', home],
    [home, 'ArrowDown', inbox], [inbox, 'End', news], [news, 'Home', home],
  ]
  for (const [from, key, to] of steps) {
    fireEvent.keyDown(from, { key })
    expect(document.activeElement).toBe(to)
    expect(to.tabIndex).toBe(0)
    expect(from.tabIndex).toBe(-1)
  }
  fireEvent.keyDown(home, { key: 'Escape' })
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.keyDown(home, { key: ' ' })
  fireEvent.keyDown(home, { key: ' ', repeat: true })
  fireEvent.keyDown(home, { key: 'Enter' })
  fireEvent.click(news)
  expect(onSelect.mock.calls.map(([id]) => id)).toEqual(['home', 'home', 'news'])
  expect(screen.getByRole('button', { name: 'Profile' }).tabIndex).toBe(0)
})

it('preserves names without visible labels and recomputes the tab stop when items change', () => {
  const props = { 'aria-label': 'Pages', showLabels: false, items, selectedId: 'draft',
    formatBadgeLabel: (item: ActivityRailItem) => item.label + ' updated' }
  const view = render(<ActivityRail {...props} />)
  expect(screen.getByRole('button', { name: 'Home' }).tabIndex).toBe(0)
  expect(screen.getByRole('button', { name: 'News updated' })).toBeTruthy()
  expect(screen.queryByText('News')).toBeNull()
  view.rerender(<ActivityRail {...props} items={[{ ...items[2], badge: 5 }]} />)
  expect(screen.getByText('5')).toBeTruthy()
  expect(screen.getByRole('button').tabIndex).toBe(0)
  view.rerender(<ActivityRail {...props} items={[items[1]]} />)
  expect(screen.getByRole('button').tabIndex).toBe(-1)
})

it('shows a single visible label at the bottom and roves horizontally across disabled links', () => {
  const onSelect = vi.fn()
  render(<RailPlacement.Provider value="bottom">
    <ActivityRail items={items.map(item => ({ ...item, href: '#' + item.id }))} aria-label="Sections"
      renderLink={props => <a {...props} data-route="" />} selectedId="home" showLabels={false} onSelect={onSelect} />
  </RailPlacement.Provider>)
  const first = screen.getByRole('link', { name: 'Home' })
  const next = screen.getByRole('link', { name: 'Inbox (117)' })
  expect(next.querySelectorAll('.ac-ActivityRail-name')).toHaveLength(1)
  expect(screen.getByText('Inbox').getAttribute('aria-hidden')).toBe('true')
  expect(first.getAttribute('aria-current')).toBe('page')
  fireEvent.keyDown(first, { key: 'ArrowRight' })
  expect(document.activeElement).toBe(next)
  fireEvent.keyDown(next, { key: 'ArrowLeft' })
  expect(document.activeElement).toBe(first)
  fireEvent.keyDown(first, { key: 'Enter' })
  expect(onSelect).toHaveBeenCalledOnce()
})
