// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import postcss from 'postcss'
import { expect, it } from 'vitest'

it.each(['styles.css', 'styles.unlayered.css'])('%s ships only local font references and scoped rules', name => {
  const css = readFileSync('dist/' + name, 'utf8')
  expect(css).not.toMatch(/https?:\/\//)
  expect(css.includes('@layer ac.components')).toBe(name === 'styles.css')
  postcss.parse(css).walkRules(rule => {
    for (const selector of rule.selectors) expect(selector).toMatch(/^\.ac-Math\b/)
  })
  const files = [...css.matchAll(/url\(([^)]+)\)/g)].map(match => match[1])
  const fonts = readdirSync('dist/fonts')
  expect(fonts.length).toBeGreaterThan(0)
  expect(files.sort()).toEqual(fonts.map(font => './fonts/' + font).sort())
  for (const path of files) {
    expect(path).toMatch(/^\.\/fonts\/[\w-]+\.(woff2?|ttf)$/)
    expect(statSync(join('dist', path)).size).toBeGreaterThan(0)
  }
})

it('creates nodes without HTML sinks and keeps renderer dependencies out of sibling libraries', () => {
  function sources(dir: string): string {
    return readdirSync(dir, { withFileTypes: true }).map(file => {
      const path = join(dir, file.name)
      if (file.isDirectory()) return sources(path)
      return /\.(tsx?|css)$/.test(path) ? readFileSync(path, 'utf8') : ''
    }).join('\n')
  }
  const sink = 'dangerously' + 'SetInnerHTML'
  expect(sources('src')).not.toContain(sink)
  expect(sources('../workspace/src')).not.toContain(sink)
  for (const name of ['tokens', 'ui', 'workspace', 'client-core']) {
    const manifest = JSON.parse(readFileSync('../' + name + '/package.json', 'utf8'))
    const deps = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies }
    for (const dep of ['katex', 'parse5', '@ancrel/math']) expect(deps).not.toHaveProperty(dep)
    expect(sources('../' + name + '/src')).not.toMatch(/(?:import|from)\s*[(]?\s*['"](?:katex|parse5|@ancrel\/math)\b/)
  }
})
