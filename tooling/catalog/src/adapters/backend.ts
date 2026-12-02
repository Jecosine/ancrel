import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateSchema } from '../schemas.js'
import type { BackendExport, Ecosystem, Language } from '../types.js'

const ecosystems: Record<Language, Ecosystem> = { go: 'go', python: 'pypi', rust: 'cargo', typescript: 'npm' }

/** Resolve an export reference relative to a release snapshot, including its two rooted shorthands. */
export function snapshotContractPath(ref: string): string {
  const parts = ref.replace(/^\/(?=(?:schemas|raw)\/)/, '').split('/').filter(part => part !== '.')
  if (!parts.length || !parts.every(part => /^[A-Za-z0-9._~-]+$/.test(part) && part !== '..')) {
    throw new Error('Invalid snapshot contractRef: ' + ref)
  }
  return parts.join('/')
}

export async function loadBackendExport(directory: string, language: Language): Promise<BackendExport> {
  const path = join(directory, 'ancrel.export.json')
  const input: unknown = JSON.parse(await readFile(path, 'utf8'))
  validateSchema('backend-export', input, path)
  const artifact = input as BackendExport
  if (artifact.language && artifact.language !== language) throw new Error(`${path}: expected language ${language}`)
  if (artifact.ecosystem !== 'git' && artifact.ecosystem !== ecosystems[language]) {
    throw new Error(`${path}: ecosystem ${artifact.ecosystem} does not match ${language}`)
  }
  return { ...artifact, contractRef: snapshotContractPath(artifact.contractRef) }
}
