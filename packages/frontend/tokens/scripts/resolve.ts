import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cssValue, object } from './values.ts'
import type { Leaf, Tokens } from './values.ts'
import type { Theme, Density } from '../src/types.js'

export const themes = ['dark', 'light'] as const
export const densities = ['compact', 'comfortable', 'spacious'] as const
// `crisp` and `mono` are the defaults carried by the base and theme files; only the other values have override files.
export const appearances = ['crisp', 'soft'] as const
export const accents = ['mono', 'teal', 'indigo', 'amber', 'rose'] as const
export type Context = `${Theme}/${Density}`
// Extra contrast contexts are named `theme/comfortable/appearance/accent`, so the key is a plain string.
export type Contexts = Map<string, Tokens>
export type AxisOverrides = Record<'dark' | 'light', Tokens>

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
  const density = Object.fromEntries(densities.map(d => [d, readOverrides('density', d)])) as Record<Density, Tokens>
  // Appearance and accent are product axes. Colours differ per theme, so each value ships a dark and a light file;
  // the emitted CSS pairs them with light-dark() and nesting a theme inside an accent keeps the accent.
  const axis = (name: string, values: readonly string[], defaults: string) => {
    const out: Record<string, AxisOverrides> = {}
    for (const v of values.filter(x => x !== defaults)) {
      out[v] = { dark: readOverrides(name, v + '.dark'), light: readOverrides(name, v + '.light') }
      if ([...out[v].dark.keys()].sort().join() !== [...out[v].light.keys()].sort().join()) {
        throw new Error(`${name}.${v}: dark and light must override the same keys`)
      }
    }
    const names = Object.keys(out)
    const keys = new Set<string>(names.flatMap(n => [...out[n].dark.keys()]))
    for (const n of names) {
      for (const k of keys) if (!out[n].dark.has(k)) throw new Error(`${name}.${n}: missing key ${k}`)
    }
    return { out, keys }
  }
  const appearance = axis('appearance', appearances, 'crisp')
  const accent = axis('accent', accents, 'mono')
  const axisKeys = new Set([...appearance.keys, ...accent.keys])
  const themeKeys = new Set([...theme.dark.keys(), ...theme.light.keys()])
  const densityKeys = new Set(densities.flatMap(d => [...density[d].keys()]))
  // The base keeps its default even if both variants accidentally lose the same role.
  // Require independently scoped declarations for these public families in every variant.
  for (const [path, leaf] of base) {
    if (path.startsWith('sys.') && (leaf.$type === 'color' || leaf.$type === 'shadow')) themeKeys.add(path)
    if (/^sys\.(space\.|size\.|type\.(ui|code)\.size$)/.test(path)) densityKeys.add(path)
  }
  for (const key of themeKeys) {
    if (densityKeys.has(key)) throw new Error(`N08 cross-axis duplicate override: ${key}`)
  }
  for (const key of axisKeys) {
    if (densityKeys.has(key)) throw new Error(`N08 cross-axis duplicate override: ${key}`)
  }
  // Dark surfaces of a soft product carry about 5% of a chromatic accent. Each file overrides existing
  // theme keys only, so it adds no public token; light surfaces and mono stay neutral.
  const tint: Record<string, Tokens> = {}
  for (const c of accents.filter(x => x !== 'mono')) {
    tint[c] = readOverrides('tint', c)
    for (const key of tint[c].keys()) if (!themeKeys.has(key)) throw new Error(`tint.${c}: ${key} is not a theme key`)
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
  // Every appearance x accent pairing is contrast-checked at the default density. The crisp+mono
  // pairing is already one of the contexts above.
  const combos: Contexts = new Map(contexts)
  for (const t of themes) for (const a of appearances) for (const c of accents) {
    if (a === 'crisp' && c === 'mono') continue
    combos.set(`${t}/comfortable/${a}/${c}`, resolveGraph(new Map([
      ...base, ...theme[t], ...density.comfortable,
      ...(a === 'crisp' ? [] : appearance.out[a][t]), ...(c === 'mono' ? [] : accent.out[c][t]),
      ...(a === 'soft' && c !== 'mono' && t === 'dark' ? tint[c] : []),
    ])))
  }
  // A component slot follows its target into nested scopes, even when both axis values coincide.
  for (const [p, v] of base) {
    if (!p.startsWith('comp.')) continue
    const target = alias(v.$value)
    if (target && themeKeys.has(target)) themeKeys.add(p)
    if (target && densityKeys.has(target)) densityKeys.add(p)
  }
  return {
    contexts, combos, themeKeys, densityKeys, axisKeys, tint,
    axes: { appearance: appearance.out, accent: accent.out, appearanceKeys: appearance.keys, accentKeys: accent.keys },
  }
}
