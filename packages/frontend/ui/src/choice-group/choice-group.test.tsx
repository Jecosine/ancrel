import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ChoiceGroup } from './index.js'

afterEach(cleanup)

const modes = [
  { value: 'mute', label: 'Muted', leading: <i data-testid="lead" /> },
  { value: 'active', label: 'Proactive', description: 'Speaks up on its own' },
  { value: 'dnd', label: 'Do not disturb', disabled: true },
  { value: 'quiet', label: 'Quiet' },
] as const

it('single mode is a radiogroup with a roving tab stop, columns and a hidden leading indicator', () => {
  render(<ChoiceGroup aria-label="Mode" options={modes} columns={3} defaultValue="active" />)
  const group = screen.getByRole('radiogroup', { name: 'Mode' })
  expect(group.dataset).toMatchObject({ ac: 'ChoiceGroup', type: 'single', columns: '3' })
  const radios = screen.getAllByRole('radio')
  expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false', 'false'])
  expect(radios.map(r => r.tabIndex)).toEqual([-1, 0, -1, -1])
  expect(screen.getByTestId('lead').parentElement?.getAttribute('aria-hidden')).toBe('true')
})

it('defaults to auto columns and describes an item by its description', () => {
  render(<ChoiceGroup aria-label="Mode" options={modes} />)
  expect(screen.getByRole('radiogroup').dataset.columns).toBe('auto')
  expect(screen.getByRole('radio', { name: /Proactive/ }).getAttribute('aria-describedby')).toBeTruthy()
  expect(screen.getByRole('radio', { name: /Proactive/ }).getAttribute('aria-describedby'))
    .toBe(screen.getByText('Speaks up on its own').id)
})

it('selects one item at a time, ignores the checked item and reports the value', () => {
  const onValueChange = vi.fn()
  render(<ChoiceGroup aria-label="Mode" options={modes} defaultValue="mute" onValueChange={onValueChange} />)
  fireEvent.click(screen.getByRole('radio', { name: 'Quiet' }))
  expect(screen.getByRole('radio', { name: 'Quiet' }).getAttribute('aria-checked')).toBe('true')
  expect(screen.getByRole('radio', { name: 'Muted' }).getAttribute('aria-checked')).toBe('false')
  fireEvent.click(screen.getByRole('radio', { name: 'Quiet' }))
  expect(onValueChange).toHaveBeenCalledOnce()
  expect(onValueChange).toHaveBeenCalledWith('quiet')
})

it('moves focus and selection with arrow keys, skipping disabled items', () => {
  render(<ChoiceGroup aria-label="Mode" options={modes} defaultValue="active" />)
  fireEvent.keyDown(screen.getByRole('radio', { name: /Proactive/ }), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Quiet' }))
  expect(screen.getByRole('radio', { name: 'Quiet' }).getAttribute('aria-checked')).toBe('true')
  fireEvent.keyDown(screen.getByRole('radio', { name: 'Quiet' }), { key: 'ArrowRight' })
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Muted' }))
  fireEvent.keyDown(screen.getByRole('radio', { name: 'Muted' }), { key: 'End' })
  expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Quiet' }))
})

it('follows a controlled value', () => {
  function Controlled() {
    const [value, setValue] = useState<string>('mute')
    return <ChoiceGroup aria-label="Mode" options={modes} value={value} onValueChange={setValue} />
  }
  render(<Controlled />)
  fireEvent.click(screen.getByRole('radio', { name: 'Quiet' }))
  expect(screen.getByRole('radio', { name: 'Quiet' }).getAttribute('aria-checked')).toBe('true')
})

it('multiple mode is a group of toggle buttons with aria-pressed', () => {
  const onValueChange = vi.fn()
  render(<ChoiceGroup type="multiple" aria-label="Channels" options={modes} defaultValue={['mute']} onValueChange={onValueChange} />)
  expect(screen.getByRole('group', { name: 'Channels' }).dataset.type).toBe('multiple')
  expect(screen.queryByRole('radio')).toBeNull()
  const pressed = () => screen.getAllByRole('button').map(b => b.getAttribute('aria-pressed'))
  expect(pressed()).toEqual(['true', 'false', 'false', 'false'])
  fireEvent.click(screen.getByRole('button', { name: 'Quiet' }))
  expect(pressed()).toEqual(['true', 'false', 'false', 'true'])
  expect(onValueChange).toHaveBeenLastCalledWith(['mute', 'quiet'])
  fireEvent.click(screen.getByRole('button', { name: 'Muted' }))
  expect(onValueChange).toHaveBeenLastCalledWith(['quiet'])
  expect(pressed()).toEqual(['false', 'false', 'false', 'true'])
})

it('never toggles a disabled item', () => {
  const onValueChange = vi.fn()
  render(<ChoiceGroup type="multiple" aria-label="Channels" options={modes} onValueChange={onValueChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'Do not disturb' }))
  expect(onValueChange).not.toHaveBeenCalled()
})

it('keeps a status dot in the leading slot out of the accessible name', () => {
  render(<ChoiceGroup aria-label="Mode" options={[{ value: 'live', label: 'Live', leading: <span data-testid="dot" /> }]} />)
  expect(screen.getByRole('radio', { name: 'Live' })).toBeTruthy()
  expect(screen.getByTestId('dot').closest('.ac-ChoiceGroupLeading')!.getAttribute('aria-hidden')).toBe('true')
})
