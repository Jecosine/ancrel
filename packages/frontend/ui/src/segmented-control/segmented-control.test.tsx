import { createRef, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SegmentedControl } from './index.js'

afterEach(cleanup)

const options = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week', icon: <svg data-testid="icon" /> },
  { value: 'month', label: 'Month', disabled: true },
  { value: 'year', label: 'Year' },
] as const

it('is a radiogroup of radios with a roving tab stop on the checked item', () => {
  const ref = createRef<HTMLDivElement>()
  render(<SegmentedControl ref={ref} aria-label="Range" options={options} defaultValue="week" size="sm" fullWidth />)
  const group = screen.getByRole('radiogroup', { name: 'Range' })
  expect(ref.current).toBe(group)
  expect(group.dataset).toMatchObject({ ac: 'SegmentedControl', size: 'sm', fullWidth: 'true' })
  const radios = screen.getAllByRole('radio')
  expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false'])
  expect(radios.map(r => r.tabIndex)).toEqual([-1, 0, -1, -1])
  expect(screen.getByTestId('icon').parentElement?.getAttribute('aria-hidden')).toBe('true')
})

it('puts the tab stop on the first enabled item while nothing is checked', () => {
  render(<SegmentedControl aria-label="Range" options={options} />)
  expect(screen.getAllByRole('radio').map(r => r.tabIndex)).toEqual([0, -1, -1, -1])
  expect(screen.getAllByRole('radio').every(r => r.getAttribute('aria-checked') === 'false')).toBe(true)
})

it('selects on click when uncontrolled and reports the change once', () => {
  const onValueChange = vi.fn()
  render(<SegmentedControl aria-label="Range" options={options} defaultValue="day" onValueChange={onValueChange} />)
  fireEvent.click(screen.getByRole('radio', { name: 'Year' }))
  expect(screen.getByRole('radio', { name: 'Year' }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('radio', { name: 'Day' }).getAttribute('aria-checked')).toBe('false')
  fireEvent.click(screen.getByRole('radio', { name: 'Year' }))
  expect(onValueChange).toHaveBeenCalledOnce()
  expect(onValueChange).toHaveBeenCalledWith('year')
})

it('stays on the controlled value until the owner updates it', () => {
  const onValueChange = vi.fn()
  function Controlled() {
    const [value, setValue] = useState<'day' | 'week' | 'month' | 'year'>('day')
    return <SegmentedControl aria-label="Range" options={options} value={value}
      onValueChange={next => { onValueChange(next); if (next !== 'week') setValue(next) }} />
  }
  render(<Controlled />)
  fireEvent.click(screen.getByRole('radio', { name: 'Week' }))
  expect(onValueChange).toHaveBeenLastCalledWith('week')
  expect(screen.getByRole('radio', { name: 'Day' }).getAttribute('aria-checked')).toBe('true')
  fireEvent.click(screen.getByRole('radio', { name: 'Year' }))
  expect(screen.getByRole('radio', { name: 'Year' }).getAttribute('aria-checked')).toBe('true')
})

it('moves focus and selection with the arrow keys, skipping disabled items and wrapping', () => {
  const onValueChange = vi.fn()
  render(<SegmentedControl aria-label="Range" options={options} defaultValue="week" onValueChange={onValueChange} />)
  const key = (name: string, k: string) => fireEvent.keyDown(screen.getByRole('radio', { name }), { key: k })
  key('Week', 'ArrowRight')
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Year' }))
  expect(onValueChange).toHaveBeenLastCalledWith('year')
  key('Year', 'ArrowRight')
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Day' }))
  key('Day', 'ArrowLeft')
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Year' }))
  key('Year', 'Home')
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Day' }))
  key('Day', 'End')
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Year' }))
  expect(screen.getByRole('radio', { name: 'Year' }).getAttribute('aria-checked')).toBe('true')
})

it('never activates a disabled option', () => {
  const onValueChange = vi.fn()
  render(<SegmentedControl aria-label="Range" options={options} defaultValue="day" onValueChange={onValueChange} />)
  const disabled = screen.getByRole('radio', { name: 'Month' }) as HTMLButtonElement
  expect(disabled.disabled).toBe(true)
  fireEvent.click(disabled)
  expect(onValueChange).not.toHaveBeenCalled()
})

it('names the group from aria-labelledby', () => {
  render(<><span id="lbl">Granularity</span><SegmentedControl aria-labelledby="lbl" options={options} /></>)
  expect(screen.getByRole('radiogroup', { name: 'Granularity' })).toBeTruthy()
})
