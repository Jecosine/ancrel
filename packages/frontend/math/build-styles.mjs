import { cp, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import postcss from 'postcss'

const vendor = dirname(createRequire(import.meta.url).resolve('katex'))
const css = postcss.parse(await readFile(join(vendor, 'katex.min.css'), 'utf8'))
css.walkRules(rule => { rule.selectors = rule.selectors.map(selector => '.ac-Math ' + selector) })
css.walkDecls('src', decl => { decl.value = decl.value.replaceAll('url(fonts/', 'url(./fonts/') })
const scoped = css.toString() + '\n' + await readFile('src/math/math.css', 'utf8')
await cp(join(vendor, 'fonts'), 'dist/fonts', { recursive: true })
await cp(join(vendor, '../LICENSE'), 'dist/KaTeX-LICENSE')
await writeFile('dist/styles.unlayered.css', scoped)
// Keep the layer order identical to scripts/build-styles.mjs so a host that mixes
// @ancrel/math with @ancrel/ui sees one coherent cascade.
await writeFile('dist/styles.css', '@layer ac.reset, ac.docs, ac.components;\n@layer ac.components {\n' + scoped + '}\n')
