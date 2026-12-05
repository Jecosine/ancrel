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

// A standalone display block may contain blank lines and Markdown punctuation.
export function readDisplay(lines, start) {
  const opening = /^\s*\$\$/.exec(lines[start])
  if (!opening) return
  const parts = []
  for (let i = start; i < lines.length; i++) {
    const line = i === start ? lines[i].slice(opening[0].length) : lines[i]
    if (i > start && /^\s*(?:`{3,}|~{3,})/.test(line)) break
    const close = /(?:\\[\s\S]|(\$\$))/g
    let token
    while ((token = close.exec(line))) {
      if (!token[1]) continue
      if (line.slice(close.lastIndex).trim()) return
      parts.push(line.slice(0, token.index))
      return { expression: parts.join('\n').trim(), end: i + 1 }
    }
    parts.push(line)
  }
}

export function lineMath(text, spans, unclosed) {
  const found = new Map()
  let opening
  function unfinished() {
    if (unclosed && opening && !(opening.width === 1 && /^\d+(?:[.,]\d+)*(?:\s|[.,!?;:]|$)/.test(text.slice(opening.start + 1)))) {
      unclosed?.(opening.start)
    }
    opening = undefined
  }
  for (let i = 0; i < text.length;) {
    const span = spans.get(i)
    if (text[i] === '\\') { i += 2; continue }
    if (span?.close !== undefined) {
      unfinished()
      i = span.close + span.width
      continue
    }
    if (text[i] !== '$') { i++; continue }
    const width = text[i + 1] === '$' ? 2 : 1
    const end = i + width
    const canClose = width === 2 || (!/\s/.test(text[i - 1] ?? ' ') && !/\d/.test(text[end] ?? ''))
    if (opening?.width === width && canClose && i > opening.start + width) {
      found.set(opening.start, { expression: text.slice(opening.start + width, i), display: width === 2, end })
      opening = undefined
    } else {
      unfinished()
      if (width === 2 || !/\s/.test(text[end] ?? ' ')) opening = { start: i, width }
      else unclosed?.(i)
    }
    i = end
  }
  unfinished()
  return found
}
