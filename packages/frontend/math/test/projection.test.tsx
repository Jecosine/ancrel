import { isValidElement, type ReactNode } from 'react'
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5'
import { describe, expect, it } from 'vitest'
import { diagnostic, typeset } from '../src/math/latex.js'
import { mathNodes } from '../src/math/nodes.js'

// Compare the whole element tree, including child order and text, separately
// from the attribute allowlist. A parser upgrade must not silently lose nodes.
function parsed(node: DefaultTreeAdapterTypes.ChildNode): unknown {
  if ('tagName' in node) return [node.tagName, ...node.childNodes.map(parsed)]
  if ('value' in node) return node.value
  return null
}

function projected(node: ReactNode): unknown {
  if (!isValidElement<{ children: ReactNode[] }>(node)) return node
  return [node.type, ...node.props.children.map(projected)]
}

describe('KaTeX 0.16.47 projection', () => {
  it.each([
    ['\\frac{x}{2}', ['mfrac', ['mi', 'x'], ['mn', '2']]],
    ['\\begin{matrix}a & b \\\\ c & d\\end{matrix}', ['mtable',
      ['mtr', ['mtd', ['mstyle', ['mi', 'a']]], ['mtd', ['mstyle', ['mi', 'b']]]],
      ['mtr', ['mtd', ['mstyle', ['mi', 'c']]], ['mtd', ['mstyle', ['mi', 'd']]]]]],
    ['\\htmlData{ac-symbol=alpha}{\\alpha}', ['mi', 'α']],
  ] as const)('preserves structure for %s', (source, expected) => {
    const markup = typeset(source, {})
    const nodes = mathNodes(markup)
    const tree = nodes.map(projected)
    expect(tree).toEqual(parseFragment(markup).childNodes.map(parsed))
    expect(JSON.stringify(tree)).toContain(JSON.stringify(expected))
    if (source.includes('htmlData')) expect(JSON.stringify(nodes)).toContain('"data-ac-symbol":"alpha"')
  })

  it('detects filtered nodes while retaining their safe siblings', () => {
    const markup = '<span><mi>x</mi><unknown>filtered</unknown><mn>2</mn></span>'
    const tree = mathNodes(markup).map(projected)
    expect(tree).not.toEqual(parseFragment(markup).childNodes.map(parsed))
    expect(tree).toEqual([['span', ['mi', 'x'], null, ['mn', '2']]])
  })

  it('reports the original source offset for an invalid expression', () => {
    expect.assertions(2)
    try { typeset('x+\\unknown', {}) } catch (error) {
      expect(diagnostic(error).offset).toBe(2)
      expect(diagnostic(error).message).toContain('Undefined control sequence')
    }
  })
})
