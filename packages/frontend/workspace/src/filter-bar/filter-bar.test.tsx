// @vitest-environment jsdom
import { createRef, useState } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { observeSize } from '../../test/observe-size.js'
import { FilterBar } from './index.js'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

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

it('moves filters into one sheet, preserving its controls and inline search on reopen', () => {
  const resize = observeSize()
  const onValueChange = vi.fn()
  const props = { onValueChange, label: 'Find', value: 'abc', narrowMode: 'sheet' as const,
    activeChips: <button>Failed</button>, filterButtonLabel: 'Options', actions: <button>Export</button> }
  const view = render(<FilterBar {...props} filters={<input aria-label="Type" />} />)
  const search = view.getByRole('search', { name: 'Find' })
  const input = view.getByRole('searchbox')
  resize(search, 768)
  expect(view.getByRole('textbox')).toBeTruthy()
  resize(search, 390)
  expect(view.getByRole('searchbox')).toBe(input)
  expect(view.getByRole('group', { name: 'Active filters' })).toBeTruthy()
  expect(view.getByRole('button', { name: 'Export' })).toBeTruthy()
  fireEvent.click(view.getByText('Clear'))
  expect(onValueChange).toHaveBeenCalledWith('')
  const open = view.getByText('Options').closest('button')!
  fireEvent.click(open)
  expect(view.getByRole('dialog').dataset.detent).toBe('half')
  const field = view.getByRole('textbox') as HTMLInputElement
  fireEvent.change(field, { target: { value: 'Warnings' } })
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(view.queryByRole('textbox')).toBeNull()
  expect(document.activeElement).toBe(open)
  fireEvent.click(open)
  expect(view.getByRole('textbox')).toBe(field)
  expect(field.value).toBe('Warnings')
  view.rerender(<FilterBar {...props} filters={null} />)
  expect(view.queryByText('Options')).toBeNull()
  expect(view.queryByRole('dialog')).toBeNull()
})

it('keeps both filter component state and DOM identity on wrap and sheet round trips', () => {
  const resize = observeSize()
  function Filter() {
    const [count, setCount] = useState(0)
    return <><button onClick={() => setCount(count + 1)}>Count {count}</button><input aria-label="Draft" /></>
  }
  const view = render(<FilterBar label="Filter" value="" onValueChange={vi.fn()} narrowMode="sheet"
    narrowBreakpoint={920} filters={<Filter />} />)
  const root = view.getByRole('search')
  resize(root, 920)
  const original = view.getByRole('textbox') as HTMLInputElement
  fireEvent.change(original, { target: { value: 'pending' } })
  fireEvent.click(view.getByText('Count 0'))
  for (const width of [919, 390]) {
    resize(root, width)
    fireEvent.click(view.getByText('Filters'))
    expect(view.getByRole('textbox')).toBe(original)
    expect(view.getByText('Count 1')).toBeTruthy()
    resize(root, 920)
    expect(view.queryByRole('dialog')).toBeNull()
    expect(view.getByRole('textbox')).toBe(original)
    expect(original.value).toBe('pending')
  }
})
