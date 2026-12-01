import { mkdir, writeFile } from 'node:fs/promises'
import { tokenIndex } from '../dist/index.js'

for (const name of ['css', 'tailwind', 'dtcg']) await mkdir(`dist/${name}`, { recursive: true })

const [inset, panel] = tokenIndex
const declaration = (entry, context) => `${entry.cssVar}: ${entry.values[context]};`
await writeFile(
  'dist/css/tokens.css',
  [
    `:where(:root), :where([data-theme="dark"]) { color-scheme: dark; ${declaration(
      panel,
      'dark/comfortable',
    )} }`,
    `:where([data-theme="light"]) { color-scheme: light; ${declaration(panel, 'light/comfortable')} }`,
    `:where(:root), :where([data-density="comfortable"]) { ${declaration(inset, 'dark/comfortable')} }`,
    `:where([data-density="compact"]) { ${declaration(inset, 'dark/compact')} }`,
    '',
  ].join('\n'),
)
await writeFile(
  'dist/css/compat-dark-class.css',
  [
    `:where(html:not([data-theme])) { color-scheme: light; ${declaration(panel, 'light/comfortable')} }`,
    `:where(html.dark:not([data-theme])) { color-scheme: dark; ${declaration(panel, 'dark/comfortable')} }`,
    '',
  ].join('\n'),
)

const color = `var(${panel.cssVar})`
const space = `var(${inset.cssVar})`
const preset = { theme: { extend: { colors: { ac: { panel: color } }, spacing: { 'ac-inset': space } } } }
const json = (value) => JSON.stringify(value, null, 2) + '\n'
await writeFile(
  'dist/tailwind/v4.css',
  `@theme inline { --color-ac-panel: ${color}; --spacing-ac-inset: ${space}; }\n`,
)
await writeFile('dist/tailwind/v3-preset.js', `export default ${json(preset)}`)
await writeFile('dist/tailwind/v3-preset.cjs', `module.exports = ${json(preset)}`)
const presetType =
  'declare const preset: { theme: { extend: { colors: { ac: { panel: string } }; spacing: { "ac-inset": string } } } };\n'
await writeFile('dist/tailwind/v3-preset.d.ts', presetType + 'export default preset;\n')
await writeFile('dist/tailwind/v3-preset.d.cts', presetType + 'export = preset;\n')
const utilities = ['bg-ac-panel', 'p-ac-inset']
await writeFile(
  'dist/allowlist.json',
  json({
    version: '0.1.0',
    vars: tokenIndex.map((entry) => entry.cssVar).sort(),
    tailwind: { v3: utilities, v4: utilities },
  }),
)
await writeFile('dist/dtcg/index.json', json({ default: 'dark/comfortable', contexts: [] }))
