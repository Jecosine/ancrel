// Shared source bundled into each entry point without a runtime dependency.
// Pair exact backtick runs from right to left, leaving unmatched runs literal.
export function codeSpans(text) {
  const runs = Array.from(text.matchAll(/`+/g))
  const next = new Map()
  const spans = new Map()
  for (const run of runs.reverse()) {
    const width = run[0].length
    spans.set(run.index, { width, close: next.get(width) })
    next.set(width, run.index)
  }
  return spans
}
