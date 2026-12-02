import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fail, versionPattern } from './contract.js'

export interface Config {
  release: string
  origin?: string
  packages?: string[]
  ignore?: string[]
}
export function validOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || !URL.canParse(value)) return false
  const u = new URL(value)
  return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash
}
export async function getConfig(dir: string, required: boolean): Promise<Config | undefined> {
  const file = join(dir, '.ancrel.json')
  let text
  try { text = await readFile(file, 'utf8') }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') fail('AC_CONFIG_INVALID', 'Cannot read ' + file)
    if (required) fail('AC_CONFIG_MISSING', 'Missing ' + file, 'Create .ancrel.json with an exact release pin.')
    return
  }
  try {
    const config = JSON.parse(text)
    if (typeof config.release !== 'string' || !versionPattern.test(config.release)) throw new Error('Expected an exact release')
    for (const key of ['origin', 'catalogBase']) {
      if (config[key] !== undefined && !validOrigin(config[key])) throw new Error('Invalid HTTP(S) ' + key)
    }
    for (const key of ['packages', 'ignore']) {
      if (config[key] !== undefined && !(Array.isArray(config[key]) &&
        config[key].every((s: unknown) => typeof s === 'string' && s.length && (key !== 'packages' || /^@ancrel\/[\w.-]+$/.test(s))))) {
        throw new Error('Invalid ' + key + ' array')
      }
    }
    return { ...config, origin: config.origin ?? config.catalogBase }
  } catch (err) { return fail('AC_CONFIG_INVALID', file + ': ' + (err as Error).message) }
}
