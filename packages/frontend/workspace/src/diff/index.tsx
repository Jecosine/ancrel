import * as React from 'react'
import { Button } from '@ancrel/ui'
import { useNarrow } from '../narrow.js'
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

function Lines({ lines, single = false }: { lines: DisplayLine[]; single?: boolean }) {
  return <code className="ac-Diff-lines">{lines.map(({ kind, text, oldLine, newLine }, index) => (
    <span className="ac-Diff-row" data-kind={kind} key={index}>
      {single
        ? <span className="ac-Diff-gutter" aria-hidden="true" data-line={newLine ?? oldLine}
            data-old-line={oldLine} data-new-line={newLine} />
        : <>
          <span className="ac-Diff-gutter" aria-hidden="true" data-line={oldLine} />
          <span className="ac-Diff-gutter" aria-hidden="true" data-line={newLine} />
        </>}
      <span className="ac-Diff-text">{text}{index + 1 < lines.length ? '\n' : ''}</span>
    </span>
  ))}</code>
}

function files(lines: DisplayLine[]) {
  const headers: { start: number; name: string }[] = []
  let preamble = 0
  for (const [index, line] of lines.entries()) {
    if (line.kind === 'meta' && line.text.startsWith('diff --git ')) preamble = index
    const next = lines[index + 1]
    if (line.kind !== 'file' || !line.text.startsWith('---') ||
        next?.kind !== 'file' || !next.text.startsWith('+++')) continue
    const path = next.text.slice(4).split('\t')[0]
    const name = path === '/dev/null' ? line.text.slice(4).split('\t')[0] : path
    headers.push({ start: headers.length ? preamble || index : 0, name: name.replace(/^[ab]\//, '') })
    preamble = 0
  }
  return headers.map(({ start, name }, index) => {
    const content = lines.slice(start, headers[index + 1]?.start)
    const added = content.filter(row => row.kind === 'add').length
    const removed = content.filter(row => row.kind === 'remove').length
    return { name, lines: content, added, removed }
  })
}

function FileGroup({ file }: { file: ReturnType<typeof files>[number] }) {
  const id = React.useId()
  const [expanded, setExpanded] = React.useState(true)
  return <span className="ac-Diff-file">
    <Button className="ac-Diff-header" variant="ghost" loadingLabel="" aria-expanded={expanded} aria-controls={id}
      onClick={() => setExpanded(!expanded)}>
      <span className="ac-Diff-path">{file.name}</span>
      <span>+{file.added} / -{file.removed}</span>
    </Button>
    <span className="ac-Diff-source" id={id} hidden={!expanded}><Lines lines={file.lines} single /></span>
  </span>
}

export const UnifiedDiffBlock = React.forwardRef<HTMLPreElement, UnifiedDiffBlockProps>(function UnifiedDiffBlock(
  { diff, label = 'Unified diff', className, plain, files: supplied, narrowBreakpoint, narrowMode = 'plain' }, ref,
) {
  const lines = React.useMemo(() => readLines(diff), [diff])
  const [root, narrow] = useNarrow(ref, narrowMode === 'files' || !!supplied, narrowBreakpoint)
  const groups = React.useMemo(() => {
    if (plain || (!narrow && !supplied)) return []
    if (!supplied) return files(lines)
    return supplied.map(({ path, diff }) => {
      const rows = readLines(diff)
      return { name: path, lines: rows, added: rows.filter(row => row.kind === 'add').length,
        removed: rows.filter(row => row.kind === 'remove').length }
    })
  }, [lines, narrow, supplied, plain])
  return (
    <pre ref={root} data-narrow={narrow ? '' : undefined} role="region" aria-label={label} tabIndex={0} data-ac="UnifiedDiffBlock"
      className={className ? `ac-UnifiedDiffBlock ${className}` : 'ac-UnifiedDiffBlock'}>
      {groups.length
        ? groups.map((file, index) => <FileGroup key={index + ':' + file.name} file={file} />)
        : <Lines lines={lines} single={narrow} />}
    </pre>
  )
})
