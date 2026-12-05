import type { SimpleMarkdownProps } from './types.js'

export function sourceLines(source: string, frontmatter: SimpleMarkdownProps['frontmatter']) {
  const lines = source.split(/\r\n?|\n/)
  if (frontmatter === 'strip' && lines[0].trimEnd() === '---') {
    const end = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---')
    if (end > 0) return lines.slice(end + 1)
  }
  return lines
}
