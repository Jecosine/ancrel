import { createRef, useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Slider } from './index.js'

afterEach(cleanup)

const pct = (el: HTMLElement) => el.closest<HTMLElement>('.ac-Slider')!.style.getPropertyValue('--ac-slider-pct')

it('wraps a native range input, forwards the ref and labels it', () => {
  const ref = createRef<HTMLInputElement>()
  render(<Slider ref={ref} label="Speed" min={0.5} max={2} step={0.25} defaultValue={1} name="speed" />)
  const input = screen.getByRole('slider', { name: 'Speed' }) as HTMLInputElement
  expect(ref.current).toBe(input)
  expect(input.type).toBe('range')
  expect(input.name).toBe('speed')
  expect(input.min).toBe('0.5')
  expect(input.max).toBe('2')
  expect(input.step).toBe('0.25')
  expect(input.value).toBe('1')
})

it('accepts aria-label when there is no visible label and shows no readout by default', () => {
  const { container } = render(<Slider aria-label="Volume" defaultValue={30} />)
  expect(screen.getByRole('slider', { name: 'Volume' })).toBeTruthy()
  expect(container.querySelector('output')).toBeNull()
})

it('drives the filled track from the value as a percentage of the range', () => {
  const { rerender } = render(<Slider aria-label="Speed" min={0} max={200} value={50} onValueChange={() => {}} />)
  const input = screen.getByRole('slider')
  expect(pct(input)).toBe('25%')
  rerender(<Slider aria-label="Speed" min={0} max={200} value={200} onValueChange={() => {}} />)
  expect(pct(input)).toBe('100%')
  rerender(<Slider aria-label="Speed" min={10} max={10} value={10} onValueChange={() => {}} />)
  expect(pct(input)).toBe('0%')
})

it('updates uncontrolled state and the fill on change and reports numbers', () => {
  const onValueChange = vi.fn()
  render(<Slider aria-label="Speed" defaultValue={20} onValueChange={onValueChange} />)
  const input = screen.getByRole('slider') as HTMLInputElement
  expect(pct(input)).toBe('20%')
  fireEvent.change(input, { target: { value: '60' } })
  expect(onValueChange).toHaveBeenCalledWith(60)
  expect(input.value).toBe('60')
  expect(pct(input)).toBe('60%')
})

it('defaults to the midpoint like a native range input', () => {
  render(<Slider aria-label="Speed" min={0} max={10} />)
  expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('5')
})

it('holds the controlled value until the owner updates it', () => {
  function Controlled() {
    const [value, setValue] = useState(1)
    return <Slider aria-label="Speed" min={0} max={4} value={value} onValueChange={next => setValue(Math.min(next, 3))} />
  }
  render(<Controlled />)
  const input = screen.getByRole('slider') as HTMLInputElement
  fireEvent.change(input, { target: { value: '4' } })
  expect(input.value).toBe('3')
  expect(pct(input)).toBe('75%')
})

it('formats the readout and exposes it as aria-valuetext', () => {
  render(<Slider label="Speed" showValue min={0.5} max={2} step={0.25} defaultValue={1} formatValue={n => n.toFixed(2) + '×'} />)
  const input = screen.getByRole('slider', { name: 'Speed' })
  expect(screen.getByText('1.00×').tagName).toBe('OUTPUT')
  expect(input.getAttribute('aria-valuetext')).toBe('1.00×')
  fireEvent.change(input, { target: { value: '1.5' } })
  expect(screen.getByText('1.50×')).toBeTruthy()
  expect(input.getAttribute('aria-valuetext')).toBe('1.50×')
})

it('lets a fixed valueLabel replace the formatted readout', () => {
  render(<Slider label="Speed" showValue defaultValue={50} formatValue={n => `${n}%`} valueLabel="Normal" />)
  expect(screen.getByText('Normal').tagName).toBe('OUTPUT')
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('Normal')
})

it('is disabled natively and marks its wrapper', () => {
  const onValueChange = vi.fn()
  render(<Slider aria-label="Speed" disabled defaultValue={40} onValueChange={onValueChange} />)
  const input = screen.getByRole('slider') as HTMLInputElement
  expect(input.disabled).toBe(true)
  expect(input.closest('.ac-Slider')?.getAttribute('data-disabled')).toBe('true')
})

it('stacks by default and lays label, track and readout in one row when inline', () => {
  const { container, rerender } = render(<Slider label="Speed" showValue defaultValue={1} min={0} max={2} formatValue={n => `${n}×`} />)
  expect(container.querySelector('.ac-Slider')!.getAttribute('data-layout')).toBe('stacked')
  expect(container.querySelector('.ac-SliderHeader')).toBeTruthy()
  rerender(<Slider layout="inline" label="Speed" showValue defaultValue={1} min={0} max={2} formatValue={n => `${n}×`} />)
  const root = container.querySelector('.ac-Slider')!
  expect(root.getAttribute('data-layout')).toBe('inline')
  expect(container.querySelector('.ac-SliderHeader')).toBeNull()
  expect([...root.children].map(c => c.tagName)).toEqual(['LABEL', 'INPUT', 'OUTPUT'])
  expect(screen.getByRole('slider', { name: 'Speed' })).toBeTruthy()
  expect(root.querySelector('output')!.textContent).toBe('1×')
})
