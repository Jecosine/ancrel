import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { createApiExtractor } from '../../tooling/catalog/src/extract/api'
import { validateSchema } from '../../tooling/catalog/src/schemas'
import type { Descriptor } from '../../tooling/catalog/src/types'

const root = resolve(import.meta.dirname, '../..')
const directory = join(root, 'catalog/items')
const descriptors: Descriptor[] = readdirSync(directory).filter(file => file.endsWith('.json')).map(file => {
  const item = JSON.parse(readFileSync(join(directory, file), 'utf8'))
  validateSchema('catalog-descriptor', item, file)
  expect(file).toBe(item.id + '.json')
  return item
})

it('validates all 63 source descriptors and the runnable frontend entries', () => {
  expect(descriptors).toHaveLength(63)
  const frontend = descriptors.filter(item => item.layer === 'frontend')
  expect(frontend).toHaveLength(57)
  for (const item of frontend) {
    const section = item.id === 'fe.math' || item.id === 'fe.flow' ? 'frontend' : 'components'
    expect(item.docs).toBe('content/' + section + '/' + item.id.slice(3) + '.mdx')
    for (const example of item.examples) expect(existsSync(join(root, example.entry)), item.id).toBe(true)
  }
})

it('derives versions and public symbols for every frontend descriptor from built packages', () => {
  const extract = createApiExtractor()
  const pins = JSON.parse(readFileSync(join(import.meta.dirname, 'vite-tw3-react18/package.json'), 'utf8')).dependencies
  for (const item of descriptors) {
    if (item.layer !== 'frontend') continue
    const dir = join(root, 'packages/frontend', item.package.name.split('/')[1])
    const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    expect(name).toBe(item.package.name)
    expect(version, item.id).toBe(pins[name])
    if (item.kind === 'react-component') {
      const result = extract(dir, item.api)
      expect(result.version, item.id).toBe(version)
      const keys = result.api.props.map(prop => prop.name)
      expect(keys, item.id).toEqual(expect.arrayContaining(item.editableProps ?? []))
    } else {
      expect(extract(dir, item.api).version, item.id).toBe(version)
    }
  }
}, 30_000)
