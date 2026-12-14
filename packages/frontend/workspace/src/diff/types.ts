export interface UnifiedDiffLine {
  kind: 'file' | 'hunk' | 'add' | 'remove' | 'context' | 'meta'
  text: string
}

export interface UnifiedDiffBlockProps {
  diff: string
  label?: string
  className?: string
  plain?: boolean
  files?: readonly ClientFileDiff[]
  /** @default 768 */
  narrowBreakpoint?: number
  /** @default plain */
  narrowMode?: 'plain' | 'files'
}

export interface ClientFileDiff {
  path: string
  kind: 'added' | 'modified' | 'deleted'
  diff: string
}
