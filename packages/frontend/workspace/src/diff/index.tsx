import * as React from 'react'
import type { UnifiedDiffBlockProps, UnifiedDiffLine } from './types.js'

export type * from './types.js'
export { computeClientFileDiffs, computeUnifiedDiffText } from './preview.js'

interface DisplayLine extends UnifiedDiffLine {
  oldLine?: number
  newLine?: number
}

function readLines(diff: string): DisplayLine[] {
  if (!diff) return []
  const lines = diff.replace(/\r\n/g, '\n').split('\n')
  if (lines.at(-1) === '') lines.pop()
  let oldLine = 0
  let newLine = 0
  let oldRemaining = 0
  let newRemaining = 0
  return lines.map(text => {
    const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text)
    if (header) {
      oldLine = Number(header[1])
      oldRemaining = Number(header[2] ?? 1)
      newLine = Number(header[3])
      newRemaining = Number(header[4] ?? 1)
      return { kind: 'hunk', text }
    }

    // Within a hunk, content can itself begin with '++ ' or '-- '.
    const inHunk = oldRemaining > 0 || newRemaining > 0
    if (!inHunk && /^(?:---|\+\+\+)[ \t]/.test(text)) return { kind: 'file', text }
    const row: DisplayLine = { kind: 'meta', text }
    if (text.startsWith('+')) row.kind = 'add'
    if (text.startsWith('-')) row.kind = 'remove'
    if (text.startsWith(' ')) row.kind = 'context'
    if (oldRemaining > 0 && (row.kind === 'remove' || row.kind === 'context')) {
      row.oldLine = oldLine++
      oldRemaining--
    }
    if (newRemaining > 0 && (row.kind === 'add' || row.kind === 'context')) {
      row.newLine = newLine++
      newRemaining--
    }
    return row
  })
}

export const UnifiedDiffBlock = React.forwardRef<HTMLPreElement, UnifiedDiffBlockProps>(function UnifiedDiffBlock(
  { diff, label = 'Unified diff', className }, ref,
) {
  const lines = React.useMemo(() => readLines(diff), [diff])
  return (
    <pre ref={ref} role="region" aria-label={label} tabIndex={0} data-ac="UnifiedDiffBlock"
      className={className ? `ac-UnifiedDiffBlock ${className}` : 'ac-UnifiedDiffBlock'}>
      <code className="ac-Diff-lines">{lines.map(({ kind, text, oldLine, newLine }, index) => (
        <span className="ac-Diff-row" data-kind={kind} key={index}>
          <span className="ac-Diff-gutter" aria-hidden="true" data-line={oldLine} />
          <span className="ac-Diff-gutter" aria-hidden="true" data-line={newLine} />
          <span className="ac-Diff-text">{text}{index + 1 < lines.length ? '\n' : ''}</span>
        </span>
      ))}</code>
    </pre>
  )
})
