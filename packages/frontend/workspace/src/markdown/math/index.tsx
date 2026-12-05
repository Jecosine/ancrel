import * as React from 'react'
import { lineMath, readDisplay } from '../../../../../shared/prose-math.mjs'
import { blocks } from '../blocks.js'
import { inline } from '../inline.js'
import type { Syntax } from '../syntax.js'
import { sourceLines } from '../source.js'
import type { SimpleMarkdownProps } from '../types.js'

export interface SimpleMarkdownWithMathProps extends SimpleMarkdownProps {
  renderMath?: (latex: string, options: { display: boolean; streaming: boolean }) => React.ReactNode
}

function mathSyntax(renderMath: NonNullable<SimpleMarkdownWithMathProps['renderMath']>, streaming: boolean): Syntax {
  return {
    inline: (text, code) => text.includes('$') ? lineMath(text, code) : undefined,
    startsBlock: line => /^\s*\$\$/.test(line),
    block: readDisplay,
    render: token => renderMath(token.expression, { display: token.display ?? true, streaming }),
    multiline(lines) {
      const nodes: React.ReactNode[] = []
      for (let i = 0; i < lines.length; i++) {
        const block = readDisplay(lines, i)
        nodes.push(<React.Fragment key={i}>{i > 0 && <br />}{block
          ? this.render(block) : inline(lines[i], this)}</React.Fragment>)
        if (block) i = block.end - 1
      }
      return nodes
    },
  }
}

export const SimpleMarkdownWithMath = React.forwardRef<HTMLDivElement, SimpleMarkdownWithMathProps>(
  function SimpleMarkdownWithMath({ source, streaming = false, frontmatter, className, renderMath }, ref) {
    const content = React.useMemo(() => blocks(sourceLines(source, frontmatter), streaming,
      renderMath && mathSyntax(renderMath, streaming)), [source, streaming, frontmatter, renderMath])
    if (!content.length) return null
    return <div ref={ref} data-ac="SimpleMarkdown" className={className ? `ac-Markdown ${className}` : 'ac-Markdown'}>{content}</div>
  },
)
