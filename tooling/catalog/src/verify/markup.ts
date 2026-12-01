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
