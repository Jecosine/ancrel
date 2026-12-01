import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import postcss from 'postcss'
import valueParser from 'postcss-value-parser'
import { validateSchema } from '../schemas.js'

/** tokenIndex supplies public CSS names. DTCG source documents retain the aliases erased by resolution. */
export interface TokenName { path: string; cssVar: string }
export type TokenGraph = ReadonlyMap<string, ReadonlySet<string>>

function collectAliases(value: unknown, edges: Set<string>) {
  if (typeof value === 'string') {
    const alias = /^\{((?:ref|sys)\.[^{}]+)\}$/.exec(value)
    if (alias) edges.add(alias[1])
  } else if (value && typeof value === 'object') {
    for (const part of Object.values(value)) collectAliases(part, edges)
  }
}

export function buildTokenGraph(documents: readonly unknown[]): TokenGraph {
  const graph = new Map<string, Set<string>>()
  function visit(group: Record<string, unknown>, prefix: string) {
    for (const [name, child] of Object.entries(group)) {
      const path = prefix ? prefix + '.' + name : name
      const node = child as Record<string, unknown>
      if ('$value' in node) {
        const aliases = graph.get(path) ?? new Set<string>()
        collectAliases(node.$value, aliases)
        graph.set(path, aliases)
      } else visit(node, path)
    }
  }
  for (const document of documents) {
    validateSchema('dtcg-profile', document)
    visit(document as Record<string, unknown>, '')
  }
  return graph
}

export async function readTokenGraph(packageDir: string): Promise<TokenGraph> {
  const src = join(packageDir, 'src')
  const contexts = join(src, 'contexts')
  const files = ['ref', 'sys', 'comp'].map(layer => join(src, layer + '.tokens.json'))
  const overrides = (await readdir(contexts)).filter(name => name.endsWith('.json')).sort()
  files.push(...overrides.map(name => join(contexts, name)))
  return buildTokenGraph(await Promise.all(files.map(async file => JSON.parse(await readFile(file, 'utf8')))))
}

export function extractTokenDependencies(css: string, tokenIndex: readonly TokenName[], graph: TokenGraph) {
  const names = new Map(tokenIndex.map(token => [token.cssVar, token.path]))
  const direct = new Set<string>()
  const root = postcss.parse(css)
  const local = new Set<string>()
  root.walkDecls(/^--ac-private-/, decl => { local.add(decl.prop) })
  function collect(value: string) {
    valueParser(value).walk(node => {
      if (node.type !== 'function' || node.value.toLowerCase() !== 'var') return
      const name = node.nodes.find(n => n.type !== 'space' && n.type !== 'comment')
      if (name?.type !== 'word' || !name.value.startsWith('--ac-')) return
      if (local.has(name.value)) return
      const path = names.get(name.value)
      if (!path || !/^(sys|comp)\./.test(path)) throw new Error(`Unknown CSS token ${name.value}`)
      direct.add(path)
    })
  }
  root.walkDecls(decl => collect(decl.value))
  root.walkAtRules(rule => collect(rule.params))

  const visiting = new Set<string>()
  const closure = new Set<string>()
  function visit(path: string) {
    if (closure.has(path)) return
    if (visiting.has(path)) throw new Error(`Token alias cycle at ${path}`)
    const edges = graph.get(path)
    if (!edges) throw new Error(`Dangling token path: ${[...visiting, path].join(' -> ')}`)
    visiting.add(path)
    for (const target of edges) visit(target)
    visiting.delete(path)
    closure.add(path)
  }
  for (const path of direct) visit(path)
  return { direct: [...direct].sort(), closure: [...closure].sort() }
}
