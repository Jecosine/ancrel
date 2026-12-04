import { readdir, readFile, writeFile } from 'node:fs/promises'

// Keep the standalone originals adaptive. The site can select a different theme than the OS.
const directory = new URL('../public/diagrams/rsi/', import.meta.url)
for (const name of await readdir(directory)) {
  if (!name.endsWith('.svg') || /-(dark|light)\.svg$/.test(name)) continue
  const svg = await readFile(new URL(name, directory), 'utf8')
  const palette = /@media\s*\(prefers-color-scheme:\s*light\)\s*\{\s*(:root\s*\{[^}]+\})\s*\}/
  if (!palette.test(svg)) throw new Error('Missing light palette in ' + name)
  for (const theme of ['dark', 'light']) {
    const fixed = svg.replace(palette, theme === 'dark' ? '' : '$1')
    await writeFile(new URL(name.replace('.svg', '-' + theme + '.svg'), directory), fixed)
  }
}
