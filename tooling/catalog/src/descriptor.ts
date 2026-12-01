import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { validateSchema } from './schemas.js'
import type { Descriptor } from './types.js'

export function within(parent: string, child: string) {
  const path = relative(parent, child)
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

export async function sourceFile(root: string, path: string) {
  if (isAbsolute(path) || path.includes('\\') || path.split('/').includes('..')) {
    throw new Error(`Expected a repository-relative file path: ${path}`)
  }
  const file = await realpath(join(root, path))
  if (!within(await realpath(root), file) || !(await stat(file)).isFile()) {
    throw new Error(`Expected a file inside the repository: ${path}`)
  }
  return file
}

export async function readDescriptor(file: string, root: string): Promise<Descriptor> {
  const input: unknown = JSON.parse(await readFile(file, 'utf8'))
  validateSchema('catalog-descriptor', input, file)
  const descriptor = input as Descriptor
  await Promise.all([descriptor.docs, ...descriptor.examples.map(e => e.entry)].map(path => sourceFile(root, path)))
  return descriptor
}

export async function loadDescriptors(root: string, directory = join(root, 'catalog/items')): Promise<Descriptor[]> {
  const files = (await readdir(directory)).filter(name => name.endsWith('.json')).sort()
  const descriptors = await Promise.all(files.map(name => readDescriptor(join(directory, name), root)))
  const ids = new Set<string>()
  for (const { id } of descriptors) {
    if (ids.has(id)) throw new Error(`Duplicate catalog id: ${id}`)
    ids.add(id)
  }
  return descriptors
}
