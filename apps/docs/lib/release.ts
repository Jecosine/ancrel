import { readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { cache } from 'react'
import type { RegistryItem, ReleaseModel } from '@ancrel/catalog'
import { release } from './paths'

export type { RegistryItem, ReleaseModel }
export type NavPage = ReleaseModel['nav'][number]
export type RegistryIndex = {
  release: string
  baseUrl: string
  schemaVersion: number
  items: (Pick<RegistryItem, 'id' | 'summary' | 'layer' | 'language' | 'kind' | 'stability'> & {
    package: string; version: string; sha256: string; href: string
  })[]
}
export type TokenContext = `${'dark' | 'light'}/${'compact' | 'comfortable' | 'spacious'}`
export type TokenGroup = { [key: string]: TokenGroup | { $type: string; $value: unknown } }
export type ContrastPair = {
  context: TokenContext; fg: string; bg: string; kind: string
  ratio: number; required: number; pass: boolean
}
export type ContrastReport = { passed: number; pairs: ContrastPair[]; failures: ContrastPair[] }

const root = resolve(process.cwd(), '../..')
const snapshot = resolve(root, '.release', release)

function read(rootPath: string, path: string) {
  const file = realpathSync(resolve(rootPath, path))
  const local = relative(realpathSync(rootPath), file)
  if (local === '..' || local.startsWith('../') || isAbsolute(local)) throw new Error('Outside documentation root: ' + path)
  return readFileSync(file, 'utf8')
}

export const getReleaseModel = cache((): ReleaseModel => JSON.parse(read(snapshot, 'model.json')))
export const getRegistry = cache((): RegistryIndex => JSON.parse(read(snapshot, 'registry.json')))
export const getItem = cache((id: string): RegistryItem => JSON.parse(read(snapshot, 'registry/' + id + '.json')))
export const getTokens = cache((context?: TokenContext): TokenGroup => JSON.parse(read(snapshot, context ? 'tokens/' + context + '.json' : 'tokens.json')))
export const getContrastReport = cache((): ContrastReport => JSON.parse(read(root, 'packages/frontend/tokens/dist/reports/contrast.json')))
export const getRawMarkdown = (page: NavPage) => read(snapshot, page.raw)
export const getInclude = (path: string) => read(root, path)
export const getExample = cache((id: string) => {
  const { entry } = getItem(id).examples[0]
  return { entry, code: read(snapshot, entry), expectedPath: dirname(entry) + '/expected.md' }
})

const displayNames: Record<string, string> = {
  'fe.work-dispatch-tree': 'WorkDispatchTree',
  'fe.collapsible-split': 'CollapsibleSplit',
  'fe.scope-policy-matrix': 'ScopePolicyMatrix',
  'fe.bottom-sheet': 'Bottom Sheet',
  'fe.chip-bar': 'Chip Bar',
  'fe.overlay': 'Overlay',
  'fe.toast': 'Toast',
  'fe.ime': 'IME',
  'fe.tokens': 'Tokens',
  'fe.client-core': 'Client Core',
  'be.task-runtime': 'Task Runtime',
  'be.rsi-kernel': 'RSI Kernel',
  'be.rsi-evolution': 'RSI Evolution',
  'be.research-workflow': 'Research Workflow',
  'be.rsi-studio-template': 'RSI Studio Template',
  'be.rsi-solver-starter': 'RSI Solver Starter',
}

export function itemName(item: RegistryItem) {
  if (displayNames[item.id]) return displayNames[item.id]
  if (item.kind === 'react-component') return item.api.symbol
  return item.id.slice(3).split('-').map(part =>
    /^(?:ime|rsi|sse|http|cli|ui|api)$/i.test(part) ? part.toUpperCase() : part[0]!.toUpperCase() + part.slice(1),
  ).join(' ')
}
