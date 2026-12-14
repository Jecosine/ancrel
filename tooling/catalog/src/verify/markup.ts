import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import type { Root, RootContent } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

// jsdom is a workspace root devDependency. Fragment parsing never executes scripts or downloads resources.
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  JSDOM: { fragment(html: string): DocumentFragment }
}
export const parseHtml = (html: string) => JSDOM.fragment(html)

const markdown = unified().use(remarkParse).use(remarkGfm)
// GFM requires pipes to be escaped even in code spans. remark-gfm keeps
// surplus/missing body cells, but a bad delimiter turns a table into prose.
export function checkTables(source: string, file: string) {
  function visit(node: Root | RootContent) {
    if (node.type === 'table') {
      const count = node.align?.length
      for (const row of node.children) {
        assert.equal(row.children.length, count, file + ':' + row.position?.start.line + ' table column count mismatch')
      }
    }
    if (node.type === 'paragraph' && node.position) {
      const raw = source.slice(node.position.start.offset, node.position.end.offset)
      const lines = raw.split(/\r?\n/)
      for (let i = 1; i < lines.length; i++) {
        const delimiter = lines[i].trim()
        if (lines[i - 1].includes('|') && delimiter.includes('|') &&
            /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/.test(delimiter)) {
          throw new Error(file + ':' + (node.position.start.line + i) + ' table delimiter column count mismatch')
        }
      }
    }
    if ('children' in node) node.children.forEach(visit)
  }
  visit(markdown.parse(source))
}

export function markdownLinks(source: string, file: string, checkProjection = false) {
  const links: string[] = []
  function visit(node: Root | RootContent) {
    if ('url' in node) links.push(node.url)
    if (checkProjection && (node.type === 'text' || node.type === 'html')) {
      for (const match of node.value.matchAll(/(?:^|\s)(\/v\/\d[^/\s]*\/[^\s)<>]*)/g)) links.push(match[1])
      assert(!/^\s*(?:import|export)\b/m.test(node.value) &&
        !/<\/?(?:[A-Za-z][\w.:-]*(?=[\s/>])|>)/.test(node.value),
      file + ':' + node.position?.start.line + ' contains unprojected JSX or import/export')
    }
    if ('children' in node) node.children.forEach(visit)
  }
  visit(markdown.parse(source))
  return links
}
