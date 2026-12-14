import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CodeBlock, CopyButton, Disclosure, SplitButton, Step, Steps } from './index.js'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('copies the exact source independently of the highlighted slot and cleans up the last reset', async () => {
  vi.useFakeTimers()
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  const code = '  const x = 1;\r\n'
  const view = render(<CodeBlock code={code} filename="a.ts" language="ts" tone="contrast"
    copyLabel="Copy file" copiedLabel="Done" actions={<button>Run</button>}><pre>Highlight</pre></CodeBlock>)
  expect(screen.getByText('Highlight').closest('[data-theme]')?.getAttribute('data-theme')).toBe('dark')
  const button = screen.getByRole('button', { name: 'Copy file' })
  for (let i = 0; i < 2; i++) {
    await act(async () => { fireEvent.click(button) })
    expect(button.getAttribute('aria-live')).toBe('polite')
    expect(button.textContent).toContain('Done')
    expect(writeText).toHaveBeenLastCalledWith(code)
  }
  expect(vi.getTimerCount()).toBe(1)
  view.unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('offers readable fallback source and reports clipboard failure politely', async () => {
  const error = new Error('denied')
  const failed = vi.fn()
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(error) } })
  const view = render(<CodeBlock code="literal <span>" onCopyError={failed} />)
  expect(view.container.querySelector('pre > code')?.textContent).toBe('literal <span>')
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
  expect(await screen.findByText('Copy failed')).toBeTruthy()
  expect(failed).toHaveBeenCalledWith(error)
  view.rerender(<CopyButton text="new" />)
  expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy()
})

it.each(['busy', 'disabled'])('locks both split actions and closes an open popover while %s', state => {
  const onSelect = vi.fn()
  const onClick = vi.fn()
  const props = { onClick, items: [{ id: 'one', label: 'First', description: 'Description', onSelect },
    { id: 'two', label: 'Second', disabled: true, onSelect }] }
  const view = render(<SplitButton {...props}>Run</SplitButton>)
  const trigger = screen.getByRole('button', { name: 'More actions' })
  fireEvent.click(trigger)
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.click(screen.getByText('First'))
  expect(onSelect).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(trigger)
  fireEvent.click(trigger)
  view.rerender(<SplitButton {...props} {...{ [state]: true }}>Run</SplitButton>)
  expect(screen.queryByRole('dialog')).toBeNull()
  for (const button of screen.getAllByRole('button')) {
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(button)
  }
  expect(onClick).not.toHaveBeenCalled()
  expect(onSelect).toHaveBeenCalledOnce()
  view.rerender(<SplitButton {...props}>Run</SplitButton>)
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('uses an ordered list and places step prose before the corresponding aside', () => {
  render(<Steps layout="split">
    <Step title={<span>Start</span>} aside={<code>example</code>}>First</Step>
    <Step headingLevel={2} titleId="end" step="B" title="End">Second</Step>
  </Steps>)
  expect(screen.getByRole('heading', { level: 2 }).id).toBe('end')
  expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Start')
  expect(screen.getByRole('list').tagName).toBe('OL')
  expect(screen.getAllByRole('listitem').map(item => item.textContent)).toEqual(['StartFirstexample', 'BEndSecond'])
})

it('reads defaults once, requests controlled changes and diagnoses an ownership flip', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const props = { summary: 'Settings', children: 'Body', onOpenChange: vi.fn() }
  const view = render(<Disclosure {...props} defaultOpen />)
  const trigger = screen.getByRole('button')
  view.rerender(<Disclosure {...props} defaultOpen={false} />)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  view.rerender(<Disclosure {...props} open={false} />)
  fireEvent.click(trigger)
  expect(props.onOpenChange).toHaveBeenCalledWith(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('controlled'))
})
