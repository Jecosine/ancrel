import { codeSpans, lineMath } from '../../../../shared/prose-math.mjs'
import { inline, type RenderMath } from './inline.js'

// A row requires a separator outside code. Leave ordinary escapes for the inline parser.
function cells(line: string, math: boolean): string[] | undefined {
  if (!line.includes('|')) return
  const text = line.trim()
  const spans = codeSpans(text)
  const expressions = math && text.includes('$') ? lineMath(text, spans) : undefined
  const result: string[] = []
  let start = 0
  let separator = false
  for (let i = 0; i < text.length; i++) {
    const span = spans.get(i)
    const expression = expressions?.get(i)
    if (text[i] === '\\') i++
    else if (span?.close !== undefined) i = span.close + span.width - 1
    else if (expression) i = expression.end - 1
    else if (text[i] === '|') {
      separator = true
      if (i !== 0) result.push(text.slice(start, i).trim())
      start = i + 1
    }
  }
  if (!separator) return
  if (start < text.length) result.push(text.slice(start).trim())
  return result.length ? result : undefined
}

export function tableHeader(lines: string[], index: number, math = false) {
  if (!lines[index + 1]?.includes('-')) return
  const headers = cells(lines[index], math)
  const delimiters = cells(lines[index + 1], false)
  if (!headers || delimiters?.length !== headers.length || !delimiters.every(d => /^:?-+:?$/.test(d))) return
  const align = delimiters.map(d => d.endsWith(':') ? (d.startsWith(':') ? 'center' : 'right') : 'left')
  return { headers, align }
}

export function readTable(lines: string[], start: number, header: NonNullable<ReturnType<typeof tableHeader>>,
  streaming: boolean, startsBlock: (line: string) => boolean, renderMath?: RenderMath) {
  const { headers, align } = header
  const rows: string[][] = []
  let end = start + 2
  while (end < lines.length && !startsBlock(lines[end])) {
    const row = cells(lines[end], Boolean(renderMath))
    if (!row) break
    rows.push(row)
    end++
  }
  const pending = streaming && (end === lines.length || (end === lines.length - 1 && !lines[end].trim()))
  const content = (cell: string) => inline(cell, renderMath, true, true)
  const node = pending
    ? <p key={start} className="ac-Markdown-pending">{lines.slice(start, end).join('\n')}</p>
    : <div key={start} className="ac-Markdown-tableScroll">
        <table className="ac-Markdown-table"><thead><tr>
          {headers.map((cell, i) => <th key={i} scope="col" className="ac-Markdown-cell" data-align={align[i]}>{content(cell)}</th>)}
        </tr></thead><tbody>
          {rows.map((row, r) => <tr key={r}>{headers.map((_, i) =>
            <td key={i} className="ac-Markdown-cell" data-align={align[i]}>{content(row[i] ?? '')}</td>)}</tr>)}
        </tbody></table>
      </div>
  return { node, end }
}
