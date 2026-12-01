// Index exact backtick runs once. Unmatched runs stay literal in prose and table cells.
export function codeSpans(text: string) {
  const runs = Array.from(text.matchAll(/`+/g))
  const next = new Map<number, number>()
  const spans = new Map<number, { width: number, close?: number }>()
  for (const run of runs.reverse()) {
    const width = run[0].length
    spans.set(run.index, { width, close: next.get(width) })
    next.set(width, run.index)
  }
  return spans
}
