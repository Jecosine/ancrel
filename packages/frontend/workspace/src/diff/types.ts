export interface UnifiedDiffLine {
  kind: 'file' | 'hunk' | 'add' | 'remove' | 'context' | 'meta'
  text: string
}

export interface UnifiedDiffBlockProps {
  diff: string
  label?: string
  className?: string
}

export interface ClientFileDiff {
  path: string
  kind: 'added' | 'modified' | 'deleted'
  diff: string
}

export interface ResponsiveUnifiedDiffBlockProps extends UnifiedDiffBlockProps {
  /** @default plain */
  narrowMode?: 'plain' | 'files'
}
