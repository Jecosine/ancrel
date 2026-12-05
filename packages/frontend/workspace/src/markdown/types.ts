import type { ReactNode } from 'react'

export interface SimpleMarkdownProps {
  source: string
  streaming?: boolean
  frontmatter?: 'strip' | 'ignore'
  renderMath?: (expression: string, options: { display: boolean; streaming: boolean }) => ReactNode
  className?: string
}
