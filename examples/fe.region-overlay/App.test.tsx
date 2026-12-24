// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.js'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it.each([0, 1])('only links loaded images and removes marks for failed image %i', failed => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(private resize: () => void) {}
    observe() { this.resize() }
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(this.previousElementSibling ? 420 : 0, 0, 400, 300)
  })
  const { container } = render(<App />)
  const images = screen.getAllByRole('img')
  const link = () => container.querySelector('.ac-RegionExampleLayer [data-mark="pair-link"]')
  const labels = () => Array.from(container.querySelectorAll('text'), node => node.textContent)
  expect(labels()).toEqual([])
  fireEvent.load(images[0])
  expect(labels()).toEqual(['1'])
  expect(link()).toBeNull()
  fireEvent.load(images[1])
  expect(labels()).toEqual(['1', '2'])
  expect(link()?.getAttribute('data-draft')).toBe('true')
  expect(Array.from(container.querySelectorAll('.ac-RegionExampleLayer [data-mark="bbox"]'),
    box => box.hasAttribute('data-draft'))).toEqual([false, true])
  fireEvent.error(images[failed])
  expect(link()).toBeNull()
  expect(labels()).toEqual([failed ? '1' : '2'])
  expect(container.querySelectorAll('.ac-RegionExampleLayer [data-mark="bbox"]')).toHaveLength(1)
  expect(container.querySelectorAll('.ac-RegionExampleLayer [data-mark="inset-zoom"]')).toHaveLength(1)
})
