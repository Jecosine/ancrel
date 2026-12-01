import type { ClientFileDiff } from './types.js'

type Operation = { sign: ' ' | '+' | '-', line: string, oldLine: number, newLine: number }

function preview(before: string | undefined, after: string | undefined, path: string): string {
  if (before === after) return ''
  // Keep the newline with its line so a final newline change stays visible.
  const left = before?.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const right = after?.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const operations: Operation[] = []
  const ranges: { start: number, end: number }[] = []
  let i = 0
  let j = 0

  function append(sign: Operation['sign'], line: string) {
    const index = operations.length
    operations.push({ sign, line, oldLine: i + 1, newLine: j + 1 })
    if (sign !== '+') i++
    if (sign !== '-') j++
    if (sign === ' ') return
    const start = Math.max(0, index - 2)
    const end = index + 2
    const previous = ranges.at(-1)
    if (previous && start <= previous.end + 1) previous.end = end
    else ranges.push({ start, end })
  }

  while (i < left.length || j < right.length) {
    const a = left[i]
    const b = right[j]
    if (a !== undefined && a === b) append(' ', a)
    else if (a !== undefined && !right.slice(j, j + 5).includes(a)) append('-', a)
    else if (b !== undefined && !left.slice(i, i + 5).includes(b)) append('+', b)
    else {
      append('-', a)
      append('+', b)
    }
  }

  const output = [
    `--- ${before === undefined ? '/dev/null' : 'a/' + path}`,
    `+++ ${after === undefined ? '/dev/null' : 'b/' + path}`,
  ]
  for (const { start, end } of ranges) {
    const hunk = operations.slice(start, end + 1)
    const oldCount = hunk.filter(op => op.sign !== '+').length
    const newCount = hunk.filter(op => op.sign !== '-').length
    const oldStart = hunk[0].oldLine - Number(oldCount === 0)
    const newStart = hunk[0].newLine - Number(newCount === 0)
    output.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`)
    for (const { sign, line } of hunk) {
      output.push(sign + line.replace(/\n$/, ''))
      if (!line.endsWith('\n')) output.push('\\ No newline at end of file')
    }
  }
  return output.join('\n')
}

/** Display-only preview with two context lines and at most five lines of lookahead.
 * Use a version-control implementation for authoritative patches.
 */
export function computeUnifiedDiffText(before: string, after: string, path = 'file'): string {
  return preview(before, after, path)
}

/** Lists changed paths in sorted order with display-only previews. Each preview uses
 * at most five lines of lookahead. Use a version-control implementation for authoritative patches.
 */
export function computeClientFileDiffs(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): ClientFileDiff[] {
  const result: ClientFileDiff[] = []
  const paths = new Set([...Object.keys(before), ...Object.keys(after)])
  for (const path of [...paths].sort()) {
    const left = Object.hasOwn(before, path) ? before[path] : undefined
    const right = Object.hasOwn(after, path) ? after[path] : undefined
    if (left === right) continue
    const kind = left === undefined ? 'added' : right === undefined ? 'deleted' : 'modified'
    result.push({ path, kind, diff: preview(left, right, path) })
  }
  return result
}
