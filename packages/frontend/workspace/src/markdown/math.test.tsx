import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SimpleMarkdown } from './index.js'
import { SimpleMarkdownWithMath } from './math/index.js'

afterEach(cleanup)

it.each([SimpleMarkdown, SimpleMarkdownWithMath])('retains literal math and ordinary Markdown without a renderer', Component => {
  const { container } = render(<Component source={'Before $x$ **and**\n$$x^2$$'} />)
  expect(container.innerHTML).toBe('<div data-ac="SimpleMarkdown" class="ac-Markdown">' +
    '<p class="ac-Markdown-paragraph">Before $x$ <strong>and</strong><br>$$x^2$$</p></div>')
})

it('renders block math before inline markup, including paragraph, list, link, quote and table content', () => {
  const formula = '\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}'
  const source = ['Text **$x_1$**', '$$', formula, '$$', '$$y^2$$', '- $z$', '> $q$',
    '[value $v$](#d)', '', '| Header |', '| --- |', '| $|t|$ |'].join('\n')
  const slot = vi.fn((tex: string) => <mark>{tex}</mark>)
  const { container } = render(<SimpleMarkdownWithMath source={source} renderMath={slot} />)
  expect(slot.mock.calls).toEqual(['x_1', formula, 'y^2', 'z', 'q', 'v', '|t|'].map((tex, i) =>
    [tex, { display: i === 1 || i === 2, streaming: false }]))
  expect(container.querySelectorAll('strong mark, li mark, blockquote mark, a mark, td mark')).toHaveLength(5)
})

it('ignores code, escaped markers and currency even when real math follows', () => {
  const source = ['~~~tex', '$x$ $$x$$', '~~~', '`$code$` and ``$also$``',
    '\\$100, $5 to $10, $19.99 and $x$.', '$ a$ and $b $ and $c$1', '$$q$$ and $r$'].join('\n')
  const slot = vi.fn((tex: string) => tex)
  render(<SimpleMarkdownWithMath source={source} renderMath={slot} />)
  expect(slot.mock.calls.map(([tex]) => tex)).toEqual(['x', 'q', 'r'])
})

it('preserves open display delimiters and supplies the current streaming flag on completion', () => {
  const source = '$$\n\\frac{1}'
  const slot = vi.fn((tex: string) => <span>{tex}</span>)
  const { container, rerender } = render(<SimpleMarkdownWithMath source={source} streaming renderMath={slot} />)
  expect(slot).not.toHaveBeenCalled()
  expect(container.textContent).toContain('$$')
  rerender(<SimpleMarkdownWithMath source={source + '{2}\n$$'} streaming renderMath={slot} />)
  expect(slot).toHaveBeenLastCalledWith('\\frac{1}{2}', { display: true, streaming: true })
  rerender(<SimpleMarkdownWithMath source="$x$" renderMath={slot} />)
  expect(slot).toHaveBeenLastCalledWith('x', { display: false, streaming: false })
})
