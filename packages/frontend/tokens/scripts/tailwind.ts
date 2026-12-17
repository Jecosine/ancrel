import type { TokenIndexEntry } from '../src/types.js'

const kebab = (name: string) => name.replaceAll('.', '-').replace(/[A-Z]/g, c => '-' + c.toLowerCase())

export function tailwind(index: TokenIndexEntry[]) {
  const colors: Record<string, string> = {}
  const scales: Record<string, Record<string, string>> = {}
  const inline: string[] = []
  const utilities = new Set<string>()
  function add(entry: TokenIndexEntry, name: string, scale: string, namespace: string, prefixes: string[]) {
    const ref = `var(${entry.cssVar})`
    const key = 'ac-' + kebab(name)
    if (scale === 'colors') colors[kebab(name)] = ref
    else (scales[scale] ??= {})[key] = ref
    inline.push(`  --${namespace}-${key}: ${ref};`)
    for (const prefix of prefixes) utilities.add(`${prefix}-${key}`)
  }
  for (const entry of index) {
    const [, family, ...parts] = entry.path.split('.')
    const name = parts.join('-')
    if (entry.type === 'color') {
      // sys.accent.* is utility-named `brand-*` because action.accentInk already owns `accent-ink`.
      const color = ['surface', 'action'].includes(family) ? name : (family === 'accent' ? 'brand' : family) + '-' + name
      add(entry, color, 'colors', 'color', ['bg', 'text', 'border', 'ring', 'outline', 'fill', 'stroke'])
    } else if (family === 'space') {
      add(entry, name, 'spacing', 'spacing', ['p', 'px', 'py', 'pt', 'pr', 'pb', 'pl', 'm', 'mx', 'my', 'mt', 'mr', 'mb', 'ml', 'gap', 'gap-x', 'gap-y', 'space-x', 'space-y'])
    } else if (family === 'size' || entry.path.startsWith('comp.')) {
      add(entry, entry.path.startsWith('comp.') ? family + '-' + name : name, 'spacing', 'spacing', ['w', 'h', 'size', 'min-w', 'min-h'])
    } else if (family === 'radius') add(entry, name, 'borderRadius', 'radius', ['rounded'])
    else if (entry.path === 'sys.checkbox.radius') add(entry, 'checkbox', 'borderRadius', 'radius', ['rounded'])
    else if (family === 'elevation' || family === 'shadow') add(entry, name, 'boxShadow', 'shadow', ['shadow'])
    else if (family === 'layer') add(entry, name, 'zIndex', 'z-index', ['z'])
    else if (entry.type === 'duration') add(entry, name, 'transitionDuration', 'transition-duration', ['duration'])
    else if (entry.type === 'fontFamily') add(entry, parts[1], 'fontFamily', 'font', ['font'])
    else if (family === 'type' && parts.at(-1) === 'size') add(entry, parts.slice(0, -1).join('-'), 'fontSize', 'text', ['text'])
    else if (entry.type === 'fontWeight') add(entry, parts.slice(0, -1).join('-') + '-weight', 'fontWeight', 'font-weight', ['font'])
    else if (parts.at(-1) === 'lineHeight') add(entry, parts.slice(0, -1).join('-'), 'lineHeight', 'leading', ['leading'])
    else if (entry.type === 'cubicBezier') add(entry, name, 'transitionTimingFunction', 'ease', ['ease'])
  }
  const preset = { theme: { extend: { colors: { ac: colors }, ...scales } } }
  // The published v3 declarations were frozen at M0. Both entry points have the same runtime preset.
  const presetType = 'declare const preset: { theme: { extend: { colors: { ac: { panel: string } }; spacing: { "ac-inset": string } } } };\n'
  return { preset, presetType, css: `@theme inline {\n${inline.join('\n')}\n}\n`, utilities: [...utilities].sort() }
}
