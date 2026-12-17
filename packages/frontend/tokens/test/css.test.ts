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
  root.removeAttribute('data-appearance')
  root.removeAttribute('data-accent')
  root.removeAttribute('class')
})

it('uses zero-specificity root and attribute scopes and never publishes ref variables', () => {
  const css = sheet(main)
  function verify(rules: CSSRuleList) {
    for (const rule of Array.from(rules)) {
      if ('cssRules' in rule) verify((rule as CSSMediaRule).cssRules)
      else for (const s of (rule as CSSStyleRule).selectorText.split(', ')) {
        if (s === ':where([data-ac-touch="on"])') continue
        // The soft + chromatic accent surface tint is the one compound scope; it opts out with data-surface-tint="neutral".
        if (/^:where\(\[data-appearance="soft"\]\[data-accent="(?:teal|indigo|amber|rose)"\]:not\(\[data-surface-tint="neutral"\]\)\)$/.test(s)) continue
        expect(s).toMatch(/^:where\((?::root|\[data-(?:theme|density|appearance|accent)="[a-z]+"\])\)$/)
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

it('adds the spacious density without changing the comfortable defaults', () => {
  sheet(main)
  expect(value(root, cssVarName('sys.size.control'))).toBe('2rem')
  expect(value(root, cssVarName('sys.radius.control'))).toBe('0.375rem')
  document.body.innerHTML = '<div data-density="spacious"></div>'
  const el = document.querySelector('div')!
  const read = (path: Parameters<typeof cssVarName>[0]) => value(el, cssVarName(path))
  expect(read('sys.size.control')).toBe('2.375rem')
  expect(read('sys.size.controlSm')).toBe('2rem')
  expect(read('sys.radius.control')).toBe('0.625rem')
  expect(read('sys.radius.panel')).toBe('0.875rem')
  expect(read('sys.space.fieldInset')).toBe('0.875rem')
})

it('keeps appearance and accent defaults and lets nested axes override them independently', () => {
  sheet(main)
  const ring = cssVarName('sys.accent.solid')
  const section = cssVarName('sys.ink.section')
  expect(value(root, ring)).toBe('light-dark(#18181b, #fafafa)')
  expect(value(root, section)).toBe('light-dark(#09090b, #fafafa)')
  document.body.innerHTML = '<div data-accent="teal" data-appearance="soft"><div data-accent="mono" data-appearance="crisp"></div></div>'
  const [outer, inner] = document.querySelectorAll('div')
  expect(value(outer, ring)).toBe('light-dark(#0b7a5d, #34d399)')
  expect(value(outer, section)).toBe('light-dark(#6b6b76, #9898a3)')
  expect(value(inner, ring)).toBe('light-dark(#18181b, #fafafa)')
  expect(value(inner, section)).toBe('light-dark(#09090b, #fafafa)')
})

it('does not re-declare accent or appearance tokens from a theme scope, so a nested theme keeps its accent', () => {
  const css = sheet(main)
  const themed = Array.from(css.cssRules).filter(r => 'selectorText' in r && /data-theme/.test((r as CSSStyleRule).selectorText))
  expect(themed.length).toBe(2)
  for (const rule of themed) {
    expect(rule.cssText).not.toMatch(/--ac-sys-(?:accent|border-(?:field|fieldHover|choice|divider)|ink-section)/)
  }
})

it('tints only dark surfaces under soft with a chromatic accent and leaves light, mono and crisp neutral', () => {
  const rules = Array.from(sheet(main).cssRules).filter(r => 'selectorText' in r && /surface-tint/.test((r as CSSStyleRule).selectorText))
  expect(rules.map(r => (r as CSSStyleRule).selectorText.match(/data-accent="(\w+)"/)![1])).toEqual(['teal', 'indigo', 'amber', 'rose'])
  const panel = cssVarName('sys.surface.panel')
  for (const rule of rules) {
    const match = new RegExp(panel + ': light-dark\\(#ffffff, (#[0-9a-f]{6})\\)').exec(rule.cssText)
    expect(match?.[1]).not.toBe('#111114')
  }
  expect(value(root, panel)).not.toMatch(/light-dark\(#ffffff, #1[0-9a-f]{5}\)$/)
})
