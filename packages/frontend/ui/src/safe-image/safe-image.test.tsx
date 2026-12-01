import { createRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SafeImage } from './index.js'

afterEach(cleanup)

it('forwards the image ref and retries every source change, including returning to a failed URL', () => {
  const ref = createRef<HTMLImageElement>()
  const report = vi.fn()
  const image = (src: string) => <SafeImage src={src} alt="Cover" className="cover" ref={ref} onLoadError={report} />
  const { rerender } = render(image('first.jpg'))
  const first = screen.getByRole('img', { name: 'Cover' })
  expect(ref.current).toBe(first)
  expect(first.getAttribute('loading')).toBe('lazy')
  expect(first.getAttribute('decoding')).toBe('async')
  fireEvent.error(first)
  const fallback = screen.getByRole('img', { name: 'Cover' })
  expect(fallback.tagName).toBe('SPAN')
  expect(fallback.textContent).toBe('Cover')
  expect(fallback.querySelector('svg')).toBeTruthy()
  expect(report).toHaveBeenCalledWith('first.jpg')
  expect(ref.current).toBeNull()
  rerender(image('first.jpg'))
  expect(screen.getByRole('img')).toBe(fallback)
  rerender(image('second.jpg'))
  expect(ref.current?.getAttribute('src')).toBe('second.jpg')
  fireEvent.error(ref.current!)
  expect(report.mock.calls).toEqual([['first.jpg'], ['second.jpg']])
  rerender(image('first.jpg'))
  expect(ref.current?.tagName).toBe('IMG')
  expect(ref.current?.dataset.ac).toBe('SafeImage')
})

it('supports custom fallback, decorative images and a missing source without an error event', () => {
  const report = vi.fn()
  const { rerender } = render(<SafeImage src="" alt="Map" fallback={<strong>Unavailable</strong>} onLoadError={report} />)
  expect(screen.getByRole('img', { name: 'Map' }).textContent).toBe('Unavailable')
  expect(report).not.toHaveBeenCalled()
  rerender(<SafeImage alt="" />)
  expect(screen.queryByRole('img')).toBeNull()
  rerender(<SafeImage src="new.png" alt="Map" loading="eager" decoding="sync" fallback="Unavailable" />)
  const image = screen.getByRole('img')
  expect(image.getAttribute('loading')).toBe('eager')
  expect(image.getAttribute('decoding')).toBe('sync')
  fireEvent.error(image)
  expect(screen.getByRole('img', { name: 'Map' }).textContent).toBe('Unavailable')
})

it('supports images that only supply a responsive source set', () => {
  const report = vi.fn()
  render(<SafeImage srcSet="small.png 1x, large.png 2x" alt="Map" onLoadError={report} />)
  const image = screen.getByRole('img')
  Object.defineProperty(image, 'currentSrc', { value: 'large.png' })
  fireEvent.error(image)
  expect(report).toHaveBeenCalledWith('large.png')
})
