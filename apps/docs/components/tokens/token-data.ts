import { DENSITIES, THEMES, tokenIndex, type TokenIndexEntry } from '@ancrel/tokens'
import preset from '@ancrel/tokens/tailwind-v3'
import { getReleaseModel, getTokens, type TokenContext, type TokenGroup } from '@/lib/release'

export const contexts: TokenContext[] = THEMES.flatMap(theme => DENSITIES.map(density => `${theme}/${density}` as const))
export type TokenRow = TokenIndexEntry & { family: string; utility: string; consumers: string[]; chains: Record<string, string[]> }

type Leaf = { $type: string; $value: unknown }
function flatten(group: TokenGroup, result: Map<string, Leaf>, parent = '') {
  for (const [key, value] of Object.entries(group)) {
    const path = parent ? parent + '.' + key : key
    if ('$value' in value) result.set(path, value as Leaf)
    else flatten(value, result, path)
  }
}

// Read the utility suffix from the published adapter so renames are reflected in the docs.
const prefixes: Record<string, string> = { boxShadow: 'shadow', zIndex: 'z', transitionDuration: 'duration',
  borderRadius: 'rounded', lineHeight: 'leading', fontSize: 'text', fontWeight: 'font', fontFamily: 'font', transitionTimingFunction: 'ease' }
function utilityFor(entry: TokenIndexEntry) {
  if (entry.path === 'sys.type.numeric') return 'tabular-nums'
  const ref = 'var(' + entry.cssVar + ')'
  for (const [scale, values] of Object.entries(preset.theme.extend)) {
    const entries = scale === 'colors' ? preset.theme.extend.colors.ac : values
    const name = Object.keys(entries).find(key => (entries as Record<string, unknown>)[key] === ref)
    if (!name) continue
    if (scale === 'colors') {
      const prefix = entry.path.includes('.border.') || entry.path.endsWith('.border') ? 'border'
        : entry.path.startsWith('sys.ink.') || entry.path.endsWith('.fg') || entry.path.endsWith('Ink')
        || entry.path === 'sys.accent.ink' || entry.path === 'sys.accent.onSolid' ? 'text' : 'bg'
      return prefix + '-ac-' + name
    }
    const prefix = scale === 'spacing' ? (entry.path.startsWith('sys.space.') ? 'p' : 'h') : prefixes[scale]
    return prefix + '-' + name
  }
  throw new Error('Missing published utility for ' + entry.path)
}

const componentRoles: Record<string, string> = {
  'comp.rail.width': 'sys.internal.railWidth', 'comp.split.handle.size': 'sys.space.hair', 'comp.split.handle.hitArea': 'sys.size.hitTarget',
}

export function tokenRows(): TokenRow[] {
  const { items } = getReleaseModel()
  const chains = new Map<string, Record<string, string[]>>()
  for (const context of contexts) {
    const leaves = new Map<string, Leaf>()
    flatten(getTokens(context), leaves)
    // The public DTCG files are flattened. Resolve each role to its typed reference primitive in this context.
    const signature = (leaf: Leaf) => JSON.stringify([leaf.$type, leaf.$value])
    const primitives = new Map<string, string[]>()
    for (const [path, leaf] of leaves) if (path.startsWith('ref.')) {
      const key = signature(leaf)
      primitives.set(key, [...(primitives.get(key) ?? []), path])
    }
    for (const { path } of tokenIndex) {
      const role = componentRoles[path] ?? path
      const key = signature(leaves.get(path)!)
      const candidates = primitives.get(key)
      if (!candidates || candidates.length !== 1 || key !== signature(leaves.get(role)!)) {
        throw new Error('Ambiguous token chain for ' + path + ' in ' + context)
      }
      const byContext = chains.get(path) ?? {}
      byContext[context] = [...(role === path ? [] : [role]), candidates[0]]
      chains.set(path, byContext)
    }
  }
  return tokenIndex.map(entry => ({
    ...entry, family: entry.path.startsWith('comp.') ? 'comp' : entry.path.split('.')[1],
    utility: utilityFor(entry), chains: chains.get(entry.path)!,
    consumers: items.filter(item => item.kind === 'react-component' && item.tokenDependencies.includes(entry.path)).map(item => item.id),
  }))
}
