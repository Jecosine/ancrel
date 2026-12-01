// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { formatSendShortcutDisplay, guardImeEnter, isImeComposing, isMacPlatform, shouldSubmit } from './core.js'

afterEach(() => vi.unstubAllGlobals())

it.each([{ isComposing: true, nativeEvent: {} }, { isComposing: false, nativeEvent: { isComposing: true } }])(
  '[preserve-1] checks composition on the wrapper and native event', flags => {
    const event = { key: 'Enter', ...flags }
    expect(isImeComposing(event)).toBe(true)
    expect(shouldSubmit(event, 'enter')).toBe(false)
  },
)
it.each([{ keyCode: 229 }, { nativeEvent: { keyCode: 229 } }, { which: 229 }])(
  '[preserve-2] recognizes the legacy 229 code', flags => {
    expect(isImeComposing({ key: 'Enter', isComposing: false, ...flags })).toBe(true)
  },
)
it('[preserve-3] recognizes Process on a DOM keydown or its synthetic wrapper', () => {
  expect(isImeComposing({ key: 'Process' })).toBe(true)
  const nativeEvent = { key: 'Process', isComposing: false }
  expect(isImeComposing({ key: 'Unidentified', nativeEvent })).toBe(true)
  expect(isImeComposing({ key: 'Enter', keyCode: 13 })).toBe(false)
})

it.each([
  [{ userAgentData: { platform: 'Windows' }, platform: 'MacIntel', userAgent: 'iPad' }, false],
  [{ userAgentData: { platform: 'macOS' }, platform: 'Linux' }, true],
  [{ userAgentData: { platform: '' }, platform: 'Win32', userAgent: 'Macintosh' }, false],
  [{ platform: 'MacIntel' }, true],
  [{ platform: '', userAgent: 'iPhone' }, true],
  [{ userAgent: 'iPad' }, true],
  [{ userAgent: 'iPod' }, true],
  [{}, false],
] as const)('[preserve-4] chooses the first available platform signal in %j', (nav, expected) => {
  expect(isMacPlatform(nav)).toBe(expected)
})
it('[preserve-4] falls back to the host navigator and handles SSR with no navigator', () => {
  vi.stubGlobal('navigator', { platform: 'MacIntel' })
  expect(isMacPlatform()).toBe(true)
  expect(shouldSubmit({ key: 'Enter', metaKey: true }, 'mod-enter')).toBe(true)
  expect(formatSendShortcutDisplay('mod-enter')).toBe('⌘↵')
  vi.stubGlobal('navigator', undefined)
  expect(isMacPlatform()).toBe(false)
  expect(formatSendShortcutDisplay('mod-enter')).toBe('Ctrl+Enter')
})

it('guards only composing Enter and forwards the original event without consuming it', () => {
  const handler = vi.fn()
  const wrapped = guardImeEnter(handler)
  wrapped({ key: 'Enter', nativeEvent: { keyCode: 229 } })
  expect(handler).not.toHaveBeenCalled()
  const escape = { key: 'Escape', isComposing: true }
  const enter = { key: 'Enter', preventDefault: vi.fn() }
  wrapped(escape)
  wrapped(enter)
  expect(handler.mock.calls).toEqual([[escape], [enter]])
  expect(enter.preventDefault).not.toHaveBeenCalled()
})

it.each([true, false])('matches platform-specific shortcuts with isMac=%s', isMac => {
  const opts = { isMac }
  const enter = { key: 'Enter' }
  const mod = isMac ? { metaKey: true } : { ctrlKey: true }
  const wrongMod = isMac ? { ctrlKey: true } : { metaKey: true }
  expect(formatSendShortcutDisplay('enter', opts)).toBe('↵')
  expect(formatSendShortcutDisplay('mod-enter', opts)).toBe(isMac ? '⌘↵' : 'Ctrl+Enter')
  expect(shouldSubmit(enter, 'enter', opts)).toBe(true)
  expect(shouldSubmit(enter, 'mod-enter', opts)).toBe(false)
  expect(shouldSubmit({ ...enter, ...mod }, 'mod-enter', opts)).toBe(true)
  expect(shouldSubmit({ ...enter, ...wrongMod }, 'mod-enter', opts)).toBe(false)
  for (const flags of [mod, wrongMod, { shiftKey: true }, { altKey: true }]) {
    expect(shouldSubmit({ ...enter, ...flags }, 'enter', opts)).toBe(false)
  }
  for (const flags of [{ shiftKey: true }, { altKey: true }, { key: 'a' }, { isComposing: true }]) {
    expect(shouldSubmit({ ...enter, ...mod, ...flags }, 'mod-enter', opts)).toBe(false)
  }
})
