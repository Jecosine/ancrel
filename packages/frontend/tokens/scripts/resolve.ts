import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cssValue, object } from './values.ts'
import type { Leaf, Tokens } from './values.ts'
import type { Theme, Density } from '../src/types.js'

export const themes = ['dark', 'light'] as const
export const densities = ['compact', 'comfortable'] as const
export type Context = `${Theme}/${Density}`
export type Contexts = Map<Context, Tokens>

export const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
const alias = (value: unknown) => typeof value === 'string' && /^\{([^{}]+)\}$/.exec(value)?.[1]

function readTree(dir: string, file: string, root: string) {
  const tree = readJson(join(dir, file))
  const leaves: Tokens = new Map()
  function walk(node: unknown, path: string) {
    if (!object(node)) throw new Error(`${file}: invalid group or leaf at ${path}`)
    if ('$value' in node) {
      if (typeof node.$type !== 'string') throw new Error(`${file}: missing explicit $type at ${path}`)
      leaves.set(path, node as unknown as Leaf)
    } else {
      for (const [key, child] of Object.entries(node)) {
        if (!/^(?:[a-z][a-zA-Z0-9]*|[1-3])$/.test(key)) throw new Error(`${file}: invalid key ${key}`)
        walk(child, path + '.' + key)
      }
    }
  }
  if (!object(tree) || Object.keys(tree).join() !== root) throw new Error(`${file}: expected ${root} root`)
  walk(tree[root], root)
  return leaves
}

export function resolveGraph(tokens: Tokens): Tokens {
  const resolved: Tokens = new Map()
  const visiting = new Set<string>()
  function visit(path: string): Leaf {
    const cached = resolved.get(path)
    if (cached) return cached
    if (visiting.has(path)) throw new Error(`Alias cycle: ${[...visiting, path].join(' -> ')}`)
    const token = tokens.get(path)
    if (!token) throw new Error(`Missing alias target ${path} from ${[...visiting].at(-1)}`)
    visiting.add(path)
    const target = alias(token.$value)
    let leaf = token
    if (target) {
      const value = visit(target)
      if (value.$type !== token.$type) throw new Error(`Type mismatch: ${path} -> ${target}`)
      leaf = { ...token, $value: value.$value }
    }
    const prefix = path.split('.')[0]
    if (prefix === 'ref' ? target : !(target && target.startsWith(prefix === 'comp' ? 'sys.' : 'ref.'))) {
      throw new Error(`Invalid ${prefix} alias layer at ${path}`)
    }
    cssValue(path, leaf)
    visiting.delete(path)
    resolved.set(path, leaf)
    return leaf
  }
  for (const path of tokens.keys()) visit(path)
  return resolved
}

export function compileContexts(src: string) {
  const base: Tokens = new Map()
  for (const root of ['ref', 'sys', 'comp']) {
    for (const [p, v] of readTree(src, root + '.tokens.json', root)) base.set(p, v)
  }
  resolveGraph(base)
  const readOverrides = (axis: string, value: string) => {
    const file = `contexts/${axis}.${value}.json`
    if (!existsSync(join(src, file))) throw new Error(`N06 missing context: ${file}`)
    const overrides = readTree(src, file, 'sys')
    for (const [p, v] of overrides) {
      if (!base.has(p)) throw new Error(`${file}: missing base key ${p}`)
      if (base.get(p)!.$type !== v.$type) throw new Error(`${file}: type mismatch at ${p}`)
    }
    return overrides
  }
  const theme = { dark: readOverrides('theme', 'dark'), light: readOverrides('theme', 'light') }
  const density = { compact: readOverrides('density', 'compact'), comfortable: readOverrides('density', 'comfortable') }
  const themeKeys = new Set([...theme.dark.keys(), ...theme.light.keys()])
  const densityKeys = new Set([...density.compact.keys(), ...density.comfortable.keys()])
  // The base keeps its default even if both variants accidentally lose the same role.
  // Require independently scoped declarations for these public families in every variant.
  for (const [path, leaf] of base) {
    if (path.startsWith('sys.') && (leaf.$type === 'color' || leaf.$type === 'shadow')) themeKeys.add(path)
    if (/^sys\.(space\.|size\.|type\.(ui|code)\.size$)/.test(path)) densityKeys.add(path)
  }
  for (const key of themeKeys) {
    if (densityKeys.has(key)) throw new Error(`N08 cross-axis duplicate override: ${key}`)
  }
  const contexts: Contexts = new Map()
  for (const t of themes) for (const d of densities) {
    for (const [keys, overrides] of [[themeKeys, theme[t]], [densityKeys, density[d]]] as const) {
      for (const key of keys) {
        if (!overrides.has(key)) throw new Error(`Missing context key ${key} in ${t}/${d}`)
      }
    }
    contexts.set(`${t}/${d}`, resolveGraph(new Map([...base, ...theme[t], ...density[d]])))
  }
  // A component slot follows its target into nested scopes, even when both axis values coincide.
  for (const [p, v] of base) {
    if (!p.startsWith('comp.')) continue
    const target = alias(v.$value)
    if (target && themeKeys.has(target)) themeKeys.add(p)
    if (target && densityKeys.has(target)) densityKeys.add(p)
  }
  return { contexts, themeKeys, densityKeys }
}
