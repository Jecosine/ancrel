// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { URL } from 'node:url'
import { afterEach, expect, it } from 'vitest'
import { cssVarName } from '@ancrel/tokens'

const asset = (file: string) => readFileSync(new URL('../dist/css/' + file, import.meta.url), 'utf8')
const main = asset('tokens.css')
const bridge = asset('compat-dark-class.css')
const root = document.documentElement
const panel = cssVarName('sys.surface.panel')
const value = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim()
function sheet(text: string) {
  const style = document.createElement('style')
  style.textContent = text
  document.head.append(style)
  return style.sheet!
}
afterEach(() => {
  document.head.replaceChildren()
  document.body.replaceChildren()
  root.removeAttribute('data-theme')
  root.removeAttribute('data-density')
  root.removeAttribute('class')
})

it('uses zero-specificity root and attribute scopes and never publishes ref variables', () => {
  const css = sheet(main)
  function verify(rules: CSSRuleList) {
    for (const rule of Array.from(rules)) {
      if ('cssRules' in rule) verify((rule as CSSMediaRule).cssRules)
      else for (const s of (rule as CSSStyleRule).selectorText.split(', ')) {
        if (s === ':where([data-ac-touch="on"])') continue
        expect(s).toMatch(/^:where\((?::root|\[data-(?:theme|density)="[a-z]+"\])\)$/)
      }
    }
  }
  verify(css.cssRules)
  expect(main + bridge).not.toContain('--ac-ref-')
  expect(value(root, panel)).toBe('#111114')
  expect(value(root, cssVarName('sys.space.inset'))).toBe('0.75rem')
})

it('resolves nested themes and densities on their own elements', () => {
  sheet(main)
  document.body.innerHTML = '<div data-theme="light" data-density="compact"><div data-theme="dark" data-density="comfortable"></div></div>'
  const [outer, inner] = document.querySelectorAll('div')
  expect(value(outer, panel)).toBe('#ffffff')
  expect(value(inner, panel)).toBe('#111114')
  expect(value(outer, cssVarName('sys.space.inset'))).toBe('0.5rem')
  expect(value(inner, cssVarName('sys.space.inset'))).toBe('0.75rem')
  expect(value(outer, cssVarName('comp.split.handle.hitArea'))).toBe('2rem')
  expect(value(inner, cssVarName('comp.split.handle.hitArea'))).toBe('2.5rem')
})

it('bridges the class-based root until an explicit theme takes precedence', () => {
  sheet(main)
  sheet(bridge)
  expect(value(root, panel)).toBe('#ffffff')
  root.classList.add('dark')
  expect(value(root, panel)).toBe('#111114')
  root.dataset.theme = 'light'
  root.dataset.density = 'compact'
  expect(value(root, panel)).toBe('#ffffff')
  expect(value(root, cssVarName('sys.size.row'))).toBe('2rem')
  root.classList.remove('dark')
  root.dataset.theme = 'dark'
  expect(value(root, panel)).toBe('#111114')
})

it('sets all three durations to zero when the reduced-motion media query matches', () => {
  const css = sheet(main)
  const motion = ['sys.motion.fast', 'sys.motion.normal', 'sys.motion.slow'] as const
  expect(motion.map(p => value(root, cssVarName(p)))).toEqual(['120ms', '180ms', '300ms'])
  const rule = Array.from(css.cssRules).find(r => 'media' in r && (r as CSSMediaRule).media.mediaText === '(prefers-reduced-motion: reduce)') as CSSMediaRule
  // jsdom parses media rules but does not emulate preferences. Apply the parsed matching block.
  sheet(Array.from(rule.cssRules, r => r.cssText).join('\n'))
  expect(motion.map(p => value(root, cssVarName(p)))).toEqual(['0ms', '0ms', '0ms'])
})

it('keeps the desktop fine-pointer control scale and never inflates it from the viewport width', () => {
  const css = sheet(main)
  document.body.innerHTML = '<div data-ac-touch="auto" data-density="compact"><div data-density="comfortable"></div></div>'
  for (const el of document.querySelectorAll('div')) {
    expect(value(el, cssVarName('sys.size.hitTarget'))).toBe(el.dataset.density === 'compact' ? '2rem' : '2.5rem')
    expect(value(el, cssVarName('sys.size.control'))).toBe(el.dataset.density === 'compact' ? '1.75rem' : '2rem')
    expect(value(el, cssVarName('sys.size.chip'))).toBe(el.dataset.density === 'compact' ? '1.375rem' : '1.5rem')
  }
  const conditions = Array.from(css.cssRules).filter(r => 'media' in r).map(r => (r as CSSMediaRule).media.mediaText)
  expect(conditions).toContain('(pointer: coarse)')
  expect(conditions.some(c => /width/.test(c))).toBe(false)
  expect(main).not.toContain('[data-ac-touch="auto"]')
  const coarse = Array.from(css.cssRules).find(r => r.cssText.includes('pointer: coarse')) as CSSMediaRule
  expect(coarse.cssRules[0].cssText).toContain('--ac-sys-size-hitTarget: max(2.75rem, 44px)')
  expect(coarse.cssRules[0].cssText).toContain('--ac-sys-type-body-size: max(1rem, 16px)')
})

it('provides a touch floor only for the explicit mobile preview or touch opt-in', () => {
  sheet(main)
  document.body.innerHTML = '<div data-density="touch"></div><div data-ac-touch="on" data-density="compact"></div>'
  for (const el of document.querySelectorAll('div')) {
    expect(value(el, cssVarName('sys.size.hitTarget'))).toBe('max(2.75rem, 44px)')
    expect(value(el, cssVarName('comp.split.handle.hitArea'))).toBe('max(2.75rem, 44px)')
  }
  expect(value(root, cssVarName('comp.showcase.mobileWidth'))).toBe('390px')
})
