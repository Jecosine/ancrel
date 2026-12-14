import { readFile } from 'node:fs/promises'
import { dirname, extname, posix } from 'node:path'
import type { Root, RootContent, Table } from 'mdast'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkMdx from 'remark-mdx'
import remarkGfm from 'remark-gfm'
import remarkFrontmatter from 'remark-frontmatter'
import remarkStringify from 'remark-stringify'
import { parse as parseYaml } from 'yaml'
import { sourceFile } from '../descriptor.js'
import type { ReleaseModel } from '../model.js'

const markdown = unified().use(remarkParse).use(remarkGfm, { tablePipeAlign: false }).use(remarkStringify, { fences: true })
const mdx = markdown().use(remarkFrontmatter).use(remarkMdx)
const attributes = { Demo: 'id', Props: 'item', StateMatrix: 'item', Gallery: 'item', TokenRef: 'path', Include: 'path' }
const contexts = ['dark/compact', 'dark/comfortable', 'light/compact', 'light/comfortable']

// Keep pipe characters literal in the AST. The GFM serializer escapes them
// within table code spans. Pre-escaping here would change the displayed type.
function table(rows: string[][]): Table {
  return { type: 'table', children: rows.map(row => ({ type: 'tableRow', children: row.map(value => ({
    type: 'tableCell', children: [{ type: 'inlineCode', value: value.replace(/\s*[\r\n]+\s*/g, ' ') }],
  })) })) }
}

const code = (value: string, lang: string): RootContent => ({ type: 'code', lang, value: value.replace(/\n$/, '') })
const paragraph = (value: string): RootContent => ({ type: 'paragraph', children: [{ type: 'text', value }] })

export async function projectMarkdown(root: string, file: string, source: string, model: ReleaseModel) {
  const input = (path: string) => sourceFile(root, path).then(name => readFile(name, 'utf8'))
  let tree: Root
  try { tree = mdx.parse({ path: file, value: source }) }
  catch (error) {
    const err = error as Error & { line?: number }
    throw new Error(file + ':' + (err.line ?? 1) + ': ' + err.message)
  }
  let title: string | undefined
  async function expand(node: RootContent, after: RootContent[]): Promise<RootContent[]> {
    const fail = (message: string): never => { throw new Error(file + ':' + node.position?.start.line + ': ' + message) }
    if (node.type === 'yaml') {
      title = parseYaml(node.value)?.title
      return []
    }
    if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
      const tag = node.name ?? 'fragment'
      if (!Object.hasOwn(attributes, tag)) return fail('Unregistered MDX tag <' + tag + '>')
      const key = attributes[tag as keyof typeof attributes]
      const attr = node.attributes[0]
      if (node.children.length || node.attributes.length !== 1 || attr.type !== 'mdxJsxAttribute' ||
          attr.name !== key || typeof attr.value !== 'string') return fail(tag + ' requires one literal ' + key + ' attribute and no children')
      const value = attr.value
      if (tag === 'TokenRef') {
        const token = model.tokens.find(t => t.path === value)
        if (!token) return fail('Unknown token ' + value)
        const values = table([['Context', token.cssVar], ...contexts.map(c => [c, token.values[c]])])
        const label = { type: 'inlineCode' as const, value: token.cssVar }
        if (node.type === 'mdxJsxTextElement') { after.push(values); return [label] }
        return [{ type: 'paragraph', children: [label] }, values]
      }
      if (node.type === 'mdxJsxTextElement') return fail(tag + ' requires a block of its own')
      // A library reference can include its runnable entry alongside other source files.
      const pageId = tag === 'Include' ? model.nav.find(page => page.source === file)?.itemId : value
      const item = model.items.find(i => i.id === pageId)
      if (tag === 'Include' && value !== item?.examples[0]?.entry) {
        return [code(await input(value), extname(value).slice(1) || 'text')]
      }
      if (!item) return fail('Unknown item ' + value)
      // Galleries are visual-only; the agent-readable page already carries Props, Demo and StateMatrix.
      if (tag === 'Gallery') return item.layer === 'frontend' ? [] : fail('Gallery requires a frontend item')
      if (tag === 'Demo' || tag === 'Include') {
        const entry = item.examples[0]?.entry
        if (!entry) return fail('Missing example for ' + value)
        const expected = await input(dirname(entry) + '/expected.md')
        const notes = markdown.parse(expected).children
        if (notes[0]?.type === 'heading' && notes[0].depth === 1) notes[0].depth = 3
        return [code(await input(entry), extname(entry).slice(1)), paragraph('Expected:'), ...notes]
      }
      if (item.layer !== 'frontend') return fail(tag + ' requires a frontend API')
      const declaration = item.api.typeRef.replace(/^api\/([^/]+)\//, 'packages/frontend/$1/dist/')
      if (tag === 'Props') {
        const rows = item.kind === 'react-component'
          ? [['Prop', 'Type', 'Required', 'Default'], ...item.api.props.map(p => [p.name, p.type, String(p.required), p.default ?? '—'])]
          : [['Symbol', 'Import path'], ...item.api.symbols.map(s => [s, item.api.importPath])]
        return [table(rows), code(await input(declaration), 'ts')]
      }
      if (item.kind !== 'react-component') return fail('StateMatrix requires a React component')
      const recipeDir = dirname(declaration).replace('/dist/', '/src/')
      const css = await input(recipeDir + '/' + posix.basename(recipeDir) + '.css')
      const states = ['default', ...['hover', 'focus-visible', 'active'].filter(s => css.includes(':' + s)),
        ...['disabled', 'loading'].filter(s => item.api.props.some(p => p.name === s) || css.includes(':' + s) || css.includes('data-' + s))]
      return markdown.parse(states.map(s => '- ' + s + ' — ' + contexts.join(', ')).join('\n')).children
    }
    if (node.type.startsWith('mdx') || node.type === 'html') return fail('Unsupported ' + node.type)
    if (node.type === 'image' && node.url.startsWith('/') && !node.url.startsWith('//')) {
      node.url = model.baseUrl + node.url.replace(/^\/(?:v\/[^/]+\/)?/, '')
    }
    if ((node.type === 'link' || node.type === 'definition') && !/^([a-z]+:|#|\/\/)/i.test(node.url)) {
      const path = node.url.replace(/[?#].*$/, '')
      const suffix = node.url.slice(path.length)
      const route = path.replace(/^\/(?:v\/[^/]+\/)?/, '')
      const destination = posix.normalize(posix.join(posix.dirname(file), path))
      if (/^docs\/(?:rfcs|plans)\//.test(path.startsWith('/') ? route : destination)) {
        if (node.type === 'link') return node.children
        return []
      }
      const page = model.nav.find(p => p.source === destination ||
        (path.startsWith('/') && route === 'docs/' + p.slug + '/'))
      if (page) node.url = model.baseUrl + page.raw + suffix
      else if (path.startsWith('/')) node.url = model.baseUrl + route + suffix
    }
    if ('children' in node) {
      const trailing: RootContent[] = []
      const block = node.type === 'paragraph' || node.type === 'heading' || node.type === 'table'
      const children: RootContent[] = []
      for (const child of node.children) children.push(...await expand(child, block ? trailing : after))
      Object.assign(node, { children })
      return [node, ...trailing]
    }
    return [node]
  }
  const projected: RootContent[] = []
  for (const node of tree.children) projected.push(...await expand(node, []))
  const itemId = model.nav.find(page => page.source === file)?.itemId
  const pageItem = model.items.find(item => item.id === itemId)
  if (pageItem?.layer === 'backend') {
    const example = pageItem.examples[0]
    const contract = model.baseUrl + pageItem.api.contractRef
    projected.push(...markdown.parse('## Wire contract\n\n[Schema](' + contract + ') · [Example](' +
      model.baseUrl + example.entry + ')\n').children, code(example.command, 'sh'))
    if (!projected.some(node => node.type === 'code' && node.value === example.code.trimEnd())) {
      projected.push(code(example.code, extname(example.entry).slice(1)))
    }
  }
  tree.children = projected
  const body = markdown.stringify(tree)
  return { title: title ?? /^# (.+)$/m.exec(body)?.[1] ?? posix.basename(file, extname(file)), body }
}
