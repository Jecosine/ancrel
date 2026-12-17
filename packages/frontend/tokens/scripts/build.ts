import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { accents, appearances, compileContexts, densities, themes, readJson } from './resolve.ts'
import { contrastReport } from './contrast.ts'
import { cssValue } from './values.ts'
import type { Tokens } from './values.ts'
import { publicPaths } from '../src/manifest.ts'
import { cssVarName } from '../src/names.ts'
import type { TokenIndexEntry } from '../src/types.js'
import { styles } from './css.ts'
import { tailwind } from './tailwind.ts'

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

function tokenTree(tokens: Tokens) {
  const tree: Record<string, unknown> = {}
  for (const path of [...tokens.keys()].sort()) {
    const parts = path.split('.')
    const last = parts.pop()!
    let group = tree
    for (const part of parts) group = (group[part] ??= {}) as Record<string, unknown>
    group[last] = tokens.get(path)
  }
  return tree
}

async function build(src: string, out: string) {
  const { contexts, combos, themeKeys, densityKeys, axes, tint } = compileContexts(src)
  const defaults = contexts.get('dark/comfortable')!
  const paths = [...publicPaths].sort()
  const actual = [...defaults.keys()].filter(p => !p.startsWith('ref.') && !p.startsWith('sys.internal.')).sort()
  const frozen = new Set<string>(paths)
  if (frozen.size !== paths.length || paths.join() !== actual.join()) {
    const changes = [...paths.filter(p => !defaults.has(p)), ...actual.filter(p => !frozen.has(p))]
    throw new Error('Frozen path mismatch: ' + changes.join(', '))
  }

  function write(file: string, text: string) {
    const path = join(out, file)
    mkdirSync(dirname(path), { recursive: true })
    const temporary = path + '.' + process.pid + '.tmp'
    writeFileSync(temporary, text)
    renameSync(temporary, path)
  }
  const report = contrastReport(combos, readJson(join(src, 'contrast-pairs.json')))
  write('reports/contrast.json', json(report))
  if (report.failures.length) {
    throw new Error('N07 WCAG contrast failed: context fg bg ratio required\n' + report.failures.map(
      p => `${p.context} ${p.fg} ${p.bg} ${p.ratio.toFixed(3)} ${p.required}`,
    ).join('\n'))
  }

  const index: TokenIndexEntry[] = paths.map(path => ({
    path,
    cssVar: cssVarName(path),
    type: defaults.get(path)!.$type,
    values: Object.fromEntries([...contexts].map(([c, tokens]) => [c, cssValue(path, tokens.get(path)!)])) as TokenIndexEntry['values'],
  }))
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const adapters = tailwind(index)
  const css = styles(index, themeKeys, densityKeys, defaults, combos, {
    densities, appearances, accents, appearanceKeys: axes.appearanceKeys, accentKeys: axes.accentKeys, tint,
  })
  write('css/tokens.css', css.tokens)
  write('css/compat-dark-class.css', css.bridge)
  write('tailwind/v4.css', adapters.css)
  write('tailwind/v3-preset.js', 'export default ' + json(adapters.preset))
  write('tailwind/v3-preset.cjs', 'module.exports = ' + json(adapters.preset))
  write('tailwind/v3-preset.d.ts', adapters.presetType + 'export default preset;\n')
  write('tailwind/v3-preset.d.cts', adapters.presetType + 'export = preset;\n')
  write('allowlist.json', json({ version: manifest.version, vars: index.map(e => e.cssVar).sort(), tailwind: { v3: adapters.utilities, v4: adapters.utilities } }))
  const files = []
  for (const [context, tokens] of contexts) {
    const [theme, density] = context.split('/')
    const file = `${theme}-${density}.json`
    write('dtcg/' + file, json(tokenTree(tokens)))
    files.push({ theme, density, file })
  }
  write('dtcg/index.json', json({ version: manifest.version, default: 'dark/comfortable', axes: { theme: themes, density: densities, appearance: appearances, accent: accents }, contexts: files }))
  const { build: bundle } = await import('tsup')
  await bundle({
    entry: [join(src, 'index.ts')],
    outDir: out,
    define: { __ANCREL_TOKEN_INDEX__: JSON.stringify(index) },
  })
  const unions = ['Sys', 'Comp'].map(name => {
    const entries = paths.filter(path => path.startsWith(name.toLowerCase() + '.'))
    return 'export type ' + name + "TokenPath =\n" + entries.map(path => "  | '" + path + "'").join('\n')
  })
  write('manifest.d.ts', unions.join('\n\n') + '\n')
  console.log(`${index.length} public tokens, ${contexts.size} contexts, ${report.passed} contrast checks passed`)
}

try {
  const { values } = parseArgs({ options: { src: { type: 'string', default: 'src' }, out: { type: 'string', default: 'dist' } } })
  await build(resolve(values.src!), resolve(values.out!))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
