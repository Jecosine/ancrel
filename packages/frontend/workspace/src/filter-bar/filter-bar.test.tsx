// @vitest-environment jsdom
import { createRef } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { FilterBar } from './index.js'

afterEach(cleanup)

it('keeps search and clearing controlled and exposes the search landmark', () => {
  const onValueChange = vi.fn()
  const ref = createRef<HTMLDivElement>()
  const props = { label: 'Find items', placeholder: 'Name or ID', onValueChange, ref, className: 'layout' }
  const view = render(<FilterBar {...props} value="abc" />)
  const input = view.getByRole('searchbox', { name: 'Find items' }) as HTMLInputElement
  expect(view.getByRole('search', { name: 'Find items' })).toBe(ref.current)
  expect(ref.current?.classList.contains('layout')).toBe(true)
  expect(input.placeholder).toBe('Name or ID')
  fireEvent.change(input, { target: { value: 'abcd' } })
  expect(onValueChange).toHaveBeenLastCalledWith('abcd')
  expect(input.value).toBe('abc')
  expect(view.getByText('1 active filter')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Clear' }))
  expect(onValueChange).toHaveBeenLastCalledWith('')
  view.rerender(<FilterBar {...props} value="" />)
  expect(input.value).toBe('')
  expect(view.queryByRole('button')).toBeNull()
})

it('accepts independently interactive filters and a localized action area', () => {
  const toggle = vi.fn()
  const clear = vi.fn()
  const view = render(<FilterBar label="Search" value="Ada" onValueChange={vi.fn()}
    filters={<button onClick={toggle}>Active</button>}
    actions={<><output>2 filters</output><button onClick={clear}>Reset all</button></>} />)
  fireEvent.click(view.getByRole('button', { name: 'Active' }))
  fireEvent.click(view.getByRole('button', { name: 'Reset all' }))
  expect(toggle).toHaveBeenCalledOnce()
  expect(clear).toHaveBeenCalledOnce()
  expect(view.queryByText('Clear')).toBeNull()
})
