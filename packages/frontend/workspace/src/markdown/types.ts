export interface SimpleMarkdownProps {
  source: string
  streaming?: boolean
  frontmatter?: 'strip' | 'ignore'
  className?: string
}
