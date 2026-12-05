import { Fragment, type ReactNode } from 'react'
import { readDisplay } from '../../../../shared/prose-math.mjs'
import { inline, type RenderMath } from './inline.js'
import { readTable, tableHeader } from './table.js'

const fence = /^\s*(`{3,}|~{3,})\s*(?:([^\s`~]+).*)?$/
const heading = /^(#{1,6})\s+(.*)$/
const rule = /^\s*(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/
const quote = /^\s*> ?/
const marker = /^(\s*)(?:([-+*])|(\d+)[.)])[ \t]+(.*)$/
const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

function endsTable(line: string) {
  return !line.trim() || fence.test(line) || heading.test(line) || rule.test(line) || quote.test(line)
}

function multiline(lines: string[], renderMath?: RenderMath) {
  const nodes: ReactNode[] = []
  for (let i = 0; i < lines.length; i++) {
    const block = renderMath && readDisplay(lines, i)
    nodes.push(<Fragment key={i}>{i > 0 && <br />}{block && renderMath
      ? renderMath(block.expression, true) : inline(lines[i], renderMath)}</Fragment>)
    if (block) i = block.end - 1
  }
  return nodes
}

function indent(text: string) {
  return text.replace(/\t/g, '  ').length
}

function readList(lines: string[], start: number, first: RegExpExecArray, depth: number, renderMath?: RenderMath) {
  const base = indent(first[1])
  const ordered = first[3] !== undefined
  const Tag = ordered ? 'ol' : 'ul'
  const items: ReactNode[] = []
  let end = start
  while (end < lines.length) {
    const item = marker.exec(lines[end])
    if (!item || indent(item[1]) !== base || (item[3] !== undefined) !== ordered || rule.test(lines[end])) break
    const key = end++
    const task = /^\[([ xX])\](?:\s+(.*)|$)/.exec(item[4])
    const paragraphs = [task ? (task[2] ?? '') : item[4]]
    const children: ReactNode[] = []
    while (end < lines.length) {
      // A blank line can separate loose list items. Only consume it when the list continues.
      let next = end
      while (next < lines.length && !lines[next].trim()) next++
      if (next === lines.length) break
      const line = lines[next]
      const nested = marker.exec(line)
      const width = indent(/^\s*/.exec(line)![0])
      if (width <= base) {
        if (nested && width === base) end = next
        break
      }
      if (rule.test(line) || fence.test(line) || heading.test(line)) break
      if (nested && depth < 32) {
        const child = readList(lines, next, nested, depth + 1, renderMath)
        children.push(child.node)
        end = child.end
      } else {
        if (children.length) children.push(<p key={next} className="ac-Markdown-paragraph">{inline(line.trim(), renderMath)}</p>)
        else paragraphs.push(line.trim())
        end = next + 1
      }
    }
    items.push(<li key={key} className="ac-Markdown-item" data-task={task ? true : undefined}>
      {task ? <label><input type="checkbox" disabled checked={task[1].toLowerCase() === 'x'} /> {multiline(paragraphs, renderMath)}</label>
        : multiline(paragraphs, renderMath)}
      {children}
    </li>)
  }
  return { end, node: <Tag key={start} className="ac-Markdown-list" data-ordered={ordered || undefined}
    start={ordered ? Number(first[3]) : undefined}>{items}</Tag> }
}

export function blocks(lines: string[], streaming: boolean, renderMath?: RenderMath, depth = 0): ReactNode[] {
  const nodes: ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const start = i
    const line = lines[i++]
    if (!line.trim()) continue
    const open = fence.exec(line)
    const title = heading.exec(line)
    const display = renderMath && readDisplay(lines, start)
    if (display && renderMath) {
      nodes.push(<Fragment key={start}>{renderMath(display.expression, true)}</Fragment>)
      i = display.end
    } else if (open) {
      const close = new RegExp('^\\s*' + open[1][0] + '{' + open[1].length + ',}\\s*$')
      while (i < lines.length && !close.test(lines[i])) i++
      const code = lines.slice(start + 1, i).join('\n')
      if (i < lines.length) i++
      nodes.push(<pre key={start} className="ac-Markdown-codeBlock"><code className="ac-Markdown-code" data-language={open[2]}>{code}</code></pre>)
    } else if (title) {
      const Tag = headings[title[1].length - 1]
      nodes.push(<Tag key={start} className="ac-Markdown-heading" data-level={title[1].length}>
        {inline(title[2].replace(/\s+#+\s*$/, ''), renderMath)}</Tag>)
    } else if (rule.test(line)) {
      nodes.push(<hr key={start} className="ac-Markdown-rule" />)
    } else if (quote.test(line) && depth < 32) {
      while (i < lines.length && quote.test(lines[i])) i++
      const quoted = lines.slice(start, i).map(text => text.replace(quote, ''))
      const unfinished = streaming && (i === lines.length || (i === lines.length - 1 && !lines[i]))
      nodes.push(<blockquote key={start} className="ac-Markdown-quote">{blocks(quoted, unfinished, renderMath, depth + 1)}</blockquote>)
    } else {
      const table = tableHeader(lines, start, Boolean(renderMath))
      const list = marker.exec(line)
      if (table) {
        const parsed = readTable(lines, start, table, streaming, endsTable, renderMath)
        nodes.push(parsed.node)
        i = parsed.end
      } else if (list) {
        const parsed = readList(lines, start, list, 0, renderMath)
        nodes.push(parsed.node)
        i = parsed.end
      } else {
        while (i < lines.length && !endsTable(lines[i]) && !marker.test(lines[i]) && !tableHeader(lines, i, Boolean(renderMath)) &&
          !(renderMath && /^\s*\$\$/.test(lines[i]))) i++
        nodes.push(<p key={start} className="ac-Markdown-paragraph">{multiline(lines.slice(start, i), renderMath)}</p>)
      }
    }
  }
  return nodes
}
