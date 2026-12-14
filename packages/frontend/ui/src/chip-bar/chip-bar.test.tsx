import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ChipBar } from './index.js'

afterEach(cleanup)

it('preserves native button semantics, focus scrolling and activation', () => {
  const ref = createRef<HTMLDivElement>()
  const click = vi.fn()
  render(<ChipBar ref={ref} aria-label="Filters"><button aria-pressed onClick={click}>Active</button></ChipBar>)
  expect(ref.current).toBe(screen.getByRole('group', { name: 'Filters' }))
  expect(screen.queryByRole('tab')).toBeNull()
  const target = screen.getByRole('button', { name: 'Active', pressed: true })
  target.scrollIntoView = vi.fn()
  target.focus()
  expect(target.scrollIntoView).toHaveBeenCalledWith({ inline: 'nearest', block: 'nearest' })
  fireEvent.click(target)
  expect(click).toHaveBeenCalledOnce()
})

it.each(['ltr', 'rtl'])('shows only overflowing edges in %s', direction => {
  render(<ChipBar aria-label="Status"><button>Failed</button></ChipBar>)
  const node = screen.getByRole('group')
  const fades = () => ['left', 'right'].filter(side => node.parentElement?.hasAttribute('data-' + side))
  node.style.direction = direction
  expect(fades()).toEqual([])
  Object.defineProperties(node, { scrollWidth: { value: 300 }, clientWidth: { value: 100 } })
  const rtl = direction === 'rtl'
  fireEvent.scroll(node)
  expect(fades()).toEqual([rtl ? 'left' : 'right'])
  node.scrollLeft = rtl ? -100 : 100
  fireEvent.scroll(node)
  expect(fades()).toEqual(['left', 'right'])
  node.scrollLeft *= 2
  fireEvent.scroll(node)
  expect(fades()).toEqual([rtl ? 'right' : 'left'])
})
