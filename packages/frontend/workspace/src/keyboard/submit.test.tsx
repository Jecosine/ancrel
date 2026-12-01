import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useImeSafeSubmit, type SendShortcut } from './index.js'

function Input({ submit, mode = 'enter' }: { submit(): void; mode?: SendShortcut }) {
  return <textarea aria-label="Message" {...useImeSafeSubmit(mode, submit)} />
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('Safari compositionend followed by non-composing Enter with keyCode 229 confirms without submitting', () => {
  const submit = vi.fn()
  render(<Input submit={submit} />)
  const input = screen.getByRole('textbox')
  fireEvent.compositionStart(input)
  fireEvent.compositionEnd(input)
  expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 229, isComposing: false })).toBe(true)
  expect(submit).not.toHaveBeenCalled()
  expect(fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 })).toBe(false)
  expect(submit).toHaveBeenCalledOnce()
})

it('Chrome composing Enter and unflagged Enter between composition events are passed to the IME', () => {
  const submit = vi.fn()
  render(<Input submit={submit} />)
  const input = screen.getByRole('textbox')
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.compositionStart(input)
  fireEvent.keyDown(input, { key: 'a' })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: false })
  fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
  fireEvent.compositionEnd(input)
  expect(submit).not.toHaveBeenCalled()
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(submit).toHaveBeenCalledOnce()
})

it('guards an unmarked trailing Enter for 30ms and accepts a later ordinary Enter', () => {
  vi.useFakeTimers()
  const submit = vi.fn()
  render(<Input submit={submit} />)
  const input = screen.getByRole('textbox')
  for (const delay of [29, 30]) {
    fireEvent.compositionStart(input)
    fireEvent.compositionEnd(input)
    vi.advanceTimersByTime(delay)
    expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(delay < 30)
  }
  expect(submit).toHaveBeenCalledOnce()
})

it.each(['MacIntel', 'Win32'])('uses the selected submit mode and leaves Shift+Enter alone on %s', platform => {
  vi.stubGlobal('navigator', { platform })
  const first = vi.fn()
  const second = vi.fn()
  const view = render(<Input submit={first} />)
  const input = screen.getByRole('textbox')
  expect(fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })).toBe(true)
  view.rerender(<Input submit={second} mode="mod-enter" />)
  const modifier = platform === 'MacIntel' ? 'metaKey' : 'ctrlKey'
  const other = platform === 'MacIntel' ? 'ctrlKey' : 'metaKey'
  expect(fireEvent.keyDown(input, { key: 'Enter', [other]: true })).toBe(true)
  expect(fireEvent.keyDown(input, { key: 'Enter', [modifier]: true, shiftKey: true })).toBe(true)
  expect(fireEvent.keyDown(input, { key: 'Enter', [modifier]: true })).toBe(false)
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledOnce()
})
