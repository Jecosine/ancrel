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
        expect(s).toMatch(/^:where\((?::root|\[data-(?:theme|density)="[a-z]+"\])\)$/)
      }
    }
  }
  verify(css.cssRules)
  expect(main + bridge).not.toContain('--ac-ref-')
  expect(value(root, panel)).toBe('#18181d')
  expect(value(root, cssVarName('sys.space.inset'))).toBe('0.75rem')
})

it('resolves nested themes and densities on their own elements', () => {
  sheet(main)
  document.body.innerHTML = '<div data-theme="light" data-density="compact"><div data-theme="dark" data-density="comfortable"></div></div>'
  const [outer, inner] = document.querySelectorAll('div')
  expect(value(outer, panel)).toBe('#ffffff')
  expect(value(inner, panel)).toBe('#18181d')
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
  expect(value(root, panel)).toBe('#18181d')
  root.dataset.theme = 'light'
  root.dataset.density = 'compact'
  expect(value(root, panel)).toBe('#ffffff')
  expect(value(root, cssVarName('sys.size.row'))).toBe('2rem')
  root.classList.remove('dark')
  root.dataset.theme = 'dark'
  expect(value(root, panel)).toBe('#18181d')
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
