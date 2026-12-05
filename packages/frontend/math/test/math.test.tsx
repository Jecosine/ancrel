import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MathExpr, validateLatex } from '../src/index.js'

import { mathNodes } from '../src/math/nodes.js'

afterEach(cleanup)

it('copies only allowed output elements, attributes and numeric layout properties', () => {
  const markup = '<span id="drop" data-extra="drop" data-ac-symbol="keep" onclick="drop()" ' +
    'style="height:1.25em;position:fixed;background-image:url(remote);width:var(--other)">' +
    '<img src="remote"><script>drop()</script><span>safe</span></span>'
  const { container } = render(<>{mathNodes(markup)}</>)
  const span = container.querySelector('span')!
  expect([...span.attributes].map(a => a.name).sort()).toEqual(['data-ac-symbol', 'style'])
  expect(span.style.cssText).toBe('height: 1.25em;')
  expect(span.textContent).toBe('safe')
  expect(container.querySelector('img,script')).toBeNull()
})

it.each([
  '\\int_0^1 x^2\\,dx', '\\begin{aligned}a &= b \\\\ c &= d\\end{aligned}',
  '\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}', '\\sqrt{1+x^2}',
])('renders HTML and accessible MathML for %s', source => {
  const { container } = render(<p><MathExpr source={source} display bare ariaLabel="Expression" /></p>)
  const root = screen.getByLabelText('Expression')
  expect(root.tagName).toBe('SPAN')
  expect(root.tabIndex).toBe(0)
  expect(root.dataset).toMatchObject({ ac: 'MathExpr', display: 'block', bare: 'true' })
  expect(container.querySelector('p > .ac-Math .katex-html')).toBeTruthy()
  expect(root.querySelector('math annotation')?.textContent).toBe(source)
  if (source.startsWith('\\sqrt')) expect(root.querySelector('svg path')?.getAttribute('d')).toBeTruthy()
})

it('uses an inline span by default and isolates user macros between expressions', () => {
  const macros = { '\\R': '\\mathbb R' }
  const { container } = render(<MathExpr source={'\\gdef\\x{t}\\R'} macros={macros} className="example" />)
  expect(container.querySelector('.example')?.getAttribute('data-display')).toBe('inline')
  expect(container.querySelector('.example')?.hasAttribute('tabindex')).toBe(false)
  expect(container.querySelector('math')).toBeTruthy()
  expect(macros).toEqual({ '\\R': '\\mathbb R' })
  expect(validateLatex('\\x', { macros }).valid).toBe(false)
})

it.each(['\\href{javascript:alert(1)}{click}', '\\htmlClass{injected}{x}',
  '\\htmlData{ac-symbol=x,other=y}{z}', '\\htmlData{ac-symbol=bad id}{z}'])('rejects %s', source => {
  expect(validateLatex(source).valid).toBe(false)
  const { container } = render(<MathExpr source={source} />)
  expect(container.querySelector('code')?.textContent).toBe(source)
  expect(container.querySelector('a, .injected, [data-ac-symbol]')).toBeNull()
})

it('treats raw markup as text on the client and in server output', () => {
  const source = '<script>alert(1)</script>'
  const { container } = render(<MathExpr source={source} />)
  expect(container.querySelector('script')).toBeNull()
  expect(renderToStaticMarkup(<MathExpr source={source} />)).not.toContain('<script>')
})

it('recovers across incomplete and valid updates with raw, diagnostic and custom fallbacks', () => {
  const source = '\\frac{1}'
  const { container, rerender } = render(<MathExpr source={source} />)
  expect(container.querySelector('code')?.textContent).toBe(source)
  rerender(<MathExpr source={source} strict fallback="error" />)
  expect(screen.getByRole('status').textContent).toMatch(/KaTeX parse error/)
  rerender(<MathExpr source={source} fallback={<em>Pending</em>} />)
  expect(screen.getByText('Pending')).toBeTruthy()
  rerender(<MathExpr source={source + '{2}'} />)
  expect(container.querySelector('mfrac')).toBeTruthy()
})

it('delegates symbol events from descendants and ignores motion within the same symbol', () => {
  const onSymbolInteract = vi.fn()
  const { container } = render(<MathExpr source={'\\htmlData{ac-symbol=radius}{r^2}+1'}
    onSymbolInteract={onSymbolInteract} />)
  const symbol = container.querySelector('[data-ac-symbol="radius"]')!
  const target = symbol.querySelector('span')!
  fireEvent.mouseOver(target)
  fireEvent.mouseOver(target, { relatedTarget: symbol })
  fireEvent.click(target)
  fireEvent.mouseOut(target)
  fireEvent.click(container.querySelector('.ac-Math')!)
  expect(onSymbolInteract.mock.calls.map(([event]) => event)).toEqual([
    { symbol: 'radius', kind: 'hover' }, { symbol: 'radius', kind: 'select' }, { symbol: 'radius', kind: 'leave' },
  ])
})

it('validates expressions and reports source offsets across prose, skipping code and prices', () => {
  expect(validateLatex('\\frac{1}{2}')).toEqual({ valid: true, diagnostics: [] })
  expect(validateLatex('\\notACommand').valid).toBe(false)
  const prose = ['A $5 to $10 and $x^2$.', '~~ user ~~', '~~~', '$unused', '~~~',
    '~~ $$x$$ ~~', '$$', '\\begin{aligned}x &= 1\\end{aligned}', '$$', 'bad $\\oops$', 'open $x']
  const source = prose.join('\n')
  const result = validateLatex(source, { mode: 'prose', strict: true })
  expect(result.valid).toBe(false)
  expect(result.diagnostics.map(d => d.offset)).toEqual([source.indexOf('\\oops'), source.lastIndexOf('$x')])
  expect(validateLatex('missing $', { mode: 'prose' }).valid).toBe(false)
  expect(validateLatex('cost \\$3 and $19.99, then $$\nx', { mode: 'prose' }).valid).toBe(false)
  expect(validateLatex('\\htmlData{ac-symbol=x}{x}', { strict: true }).valid).toBe(false)
})
