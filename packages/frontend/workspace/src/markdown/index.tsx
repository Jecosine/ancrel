import * as React from 'react'
import { sourceLines } from './source.js'
import { blocks } from './blocks.js'
import type { SimpleMarkdownProps } from './types.js'

export type * from './types.js'
export { sanitizeHref } from './href.js'

export const SimpleMarkdown = React.forwardRef<HTMLDivElement, SimpleMarkdownProps>(function SimpleMarkdown(
  { source, streaming = false, frontmatter, className }, ref,
) {
  const content = React.useMemo(() => blocks(sourceLines(source, frontmatter), streaming),
    [source, streaming, frontmatter])
  if (!content.length) return null
  return <div ref={ref} data-ac="SimpleMarkdown" className={className ? `ac-Markdown ${className}` : 'ac-Markdown'}>{content}</div>
})
