import { Fragment, type ReactNode } from 'react'
import { codeSpans, lineMath } from '../../../../shared/prose-math.mjs'
import { sanitizeHref } from './href.js'

const punctuation = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/
const word = /[a-z\d_]/i
type Frame = { marker: string, start: number, nodes: ReactNode[] }

function linkEnds(text: string, spans: ReturnType<typeof codeSpans>) {
  const stack: number[] = []
  const ends = new Map<number, number>()
  for (let i = 0; i < text.length; i++) {
    const span = spans.get(i)
    if (text[i] === '\\') i++
    else if (span?.close !== undefined) i = span.close + span.width - 1
    else if (text[i] === '[') stack.push(i)
    else if (text[i] === ']' && stack.length) ends.set(stack.pop()!, i)
  }
  return ends
}

function destination(text: string, open: number) {
  if (text[open] !== '(') return
  let depth = 1
  let quote = ''
  for (let i = open + 1; i < text.length; i++) {
    const char = text[i]
    if (char === '\\') { i++; continue }
    if (quote) { if (char === quote) quote = ''; continue }
    if ((char === '"' || char === "'") && /\s/.test(text[i - 1])) quote = char
    else if (char === '(') depth++
    else if (char === ')' && --depth === 0) {
      const inner = text.slice(open + 1, i).trim()
      const parts = /^(.*?)\s+(["'])(.*?)\2$/.exec(inner)
      return { href: sanitizeHref(parts ? parts[1] : inner), title: parts?.[3], end: i + 1 }
    }
  }
}

function anchor(key: number, href: string, label: ReactNode, title?: string) {
  const external = /^https?:/i.test(href)
  return <a key={key} className="ac-Markdown-link" href={href} title={title}
    target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}>{label}</a>
}

function styled({ marker, start, nodes }: Frame) {
  if (marker === '~~') return <del key={start}>{nodes}</del>
  if (marker.length === 1) return <em key={start}>{nodes}</em>
  return <strong key={start}>{marker.length === 3 ? <em>{nodes}</em> : nodes}</strong>
}

export type RenderMath = (expression: string, display: boolean) => ReactNode

export function inline(text: string, renderMath?: RenderMath, links = true, tableCell = false): ReactNode[] {
  const spans = codeSpans(text)
  const expressions = renderMath && text.includes('$') ? lineMath(text, spans) : undefined
  const ends = links && text.includes('](') ? linkEnds(text, spans) : undefined
  const stack: Frame[] = [{ marker: '', start: 0, nodes: [] }]
  const bareUrl = /https?:\/\/[^\s<>()]+(?:\([^\s<>()]*\)[^\s<>()]*)*/iy
  let i = 0
  let plain = 0
  function flush() {
    if (plain < i) stack.at(-1)!.nodes.push(text.slice(plain, i))
  }
  while (i < text.length) {
    const char = text[i]
    const frame = stack.at(-1)!
    const span = spans.get(i)
    const bracket = ends?.get(i)
    const math = expressions?.get(i)
    if (char === '\\' && punctuation.test(text[i + 1] ?? '')) {
      flush()
      frame.nodes.push(text[i + 1])
      plain = i += 2
    } else if (span?.close !== undefined) {
      flush()
      const raw = text.slice(i + span.width, span.close)
      const code = tableCell ? raw.replace(/\\\|/g, '|') : raw
      const padded = code.startsWith(' ') && code.endsWith(' ') && code.trim()
      frame.nodes.push(<code key={i} className="ac-Markdown-inlineCode">{padded ? code.slice(1, -1) : code}</code>)
      plain = i = span.close + span.width
    } else if (math && renderMath) {
      flush()
      frame.nodes.push(<Fragment key={i}>{renderMath(math.expression, math.display)}</Fragment>)
      plain = i = math.end
    } else if (bracket !== undefined && text[bracket + 1] === '(') {
      const link = destination(text, bracket + 1)
      if (!link) { i++; continue }
      flush()
      const label = inline(text.slice(i + 1, bracket), renderMath, false, tableCell)
      frame.nodes.push(link.href ? anchor(i, link.href, label, link.title) : <Fragment key={i}>{label}</Fragment>)
      plain = i = link.end
    } else if (links && (char === 'h' || char === 'H') && (i === 0 || /[\s([,:;]/.test(text[i - 1]))) {
      bareUrl.lastIndex = i
      const url = bareUrl.exec(text)?.[0].replace(/[.,;:!?\]']+$/, '')
      if (!url || !sanitizeHref(url)) { i++; continue }
      flush()
      frame.nodes.push(anchor(i, url, url))
      plain = i += url.length
    } else if (char === '*' || char === '_' || char === '~') {
      let end = i + 1
      while (text[end] === char) end++
      const marker = text.slice(i, end)
      const prev = text[i - 1] ?? ' '
      const next = text[end] ?? ' '
      if (!/\s/.test(prev) && frame.marker && marker.startsWith(frame.marker) && (char !== '_' || !word.test(next))) {
        flush()
        let current = frame
        while (current.marker && end - i >= current.marker.length && current.marker[0] === char) {
          stack.pop()
          i += current.marker.length
          stack.at(-1)!.nodes.push(styled(current))
          current = stack.at(-1)!
        }
        plain = i
        continue
      } else if ((char === '~' ? marker === '~~' : marker.length <= 3) && !/\s/.test(next) &&
                 (char !== '_' || !word.test(prev)) && stack.length < 32) {
        flush()
        stack.push({ marker, start: i, nodes: [] })
      } else { i = end; continue }
      plain = i = end
    } else {
      i += span?.width ?? 1
    }
  }
  flush()
  while (stack.length > 1) {
    const frame = stack.pop()!
    stack.at(-1)!.nodes.push(frame.marker, <Fragment key={frame.start}>{frame.nodes}</Fragment>)
  }
  return stack[0].nodes
}
