import * as React from 'react'
import { blocks } from './blocks.js'
import type { SimpleMarkdownProps } from './types.js'

export type * from './types.js'
export { sanitizeHref } from './href.js'

export const SimpleMarkdown = React.forwardRef<HTMLDivElement, SimpleMarkdownProps>(function SimpleMarkdown(
  { source, streaming = false, frontmatter = 'ignore', className, renderMath }, ref,
) {
  const content = React.useMemo(() => {
    let lines = source.replace(/\r\n?/g, '\n').split('\n')
    if (frontmatter === 'strip' && lines[0].trimEnd() === '---') {
      const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---')
      if (end > 0) lines = lines.slice(end + 1)
    }
    return blocks(lines, streaming, renderMath && ((expression, display) =>
      renderMath(expression, { display, streaming: Boolean(streaming) })))
  }, [source, streaming, frontmatter, renderMath])
  if (!content.length) return null
  return <div ref={ref} data-ac="SimpleMarkdown" className={className ? `ac-Markdown ${className}` : 'ac-Markdown'}>{content}</div>
})
