export type Language = 'typescript' | 'go' | 'python' | 'rust'
export type Ecosystem = 'npm' | 'go' | 'pypi' | 'cargo' | 'git'
export type Stability = 'experimental' | 'stable' | 'deprecated'
export type Example = { id: string; entry: string; fixture: string; command: string }
export type PackageRef = { ecosystem: Ecosystem; name: string }
export type RegistryProp = { name: string; type: string; required: boolean; default?: string }

export type Provenance =
  | { mode: 'original'; origin: string; references?: { repo: string; commit: string; path: string; note: string }[] }
  | { mode: 'extracted'; origin: string; commit: string; path: string; rights: string; changes: string }

interface Metadata {
  id: string
  owner: string
  summary: string
  stability: Stability
  compatibility?: string
  deprecation?: { reason: string; replacementId?: string; migration: string; removeIn: string }
  unlisted?: boolean
  constraints: string[]
  antiPatterns: string[]
  provenance: Provenance
  docs: string
}

export type ComponentRef = { importPath: string; symbol: string }
export type LibraryRef = { importPath: string; symbols: string[] }
export type ComponentApi = ComponentRef & { typeRef: string; props: RegistryProp[] }
export type LibraryApi = LibraryRef & { typeRef: string }
export type BackendApi = { entrypoint: string; contractRef: string }

interface Component { kind: 'react-component'; layer: 'frontend'; language: 'typescript' }
interface Library { kind: 'library' | 'design-tokens'; layer: 'frontend'; language: 'typescript' }
interface Backend { kind: 'library' | 'service-template' | 'api-contract'; layer: 'backend'; language: Language }

export type Descriptor = Metadata & {
  package: PackageRef
  editableProps?: string[]
  examples: Example[]
} & ((Component & { api: ComponentRef }) | (Library & { api: LibraryRef }) | (Backend & { api?: Record<string, never> }))

export type RegistryItem = Metadata & {
  schemaVersion: 1
  package: PackageRef & { version: string }
  examples: (Example & { code: string })[]
} & ((Component & { api: ComponentApi; tokenDependencies: string[] }) | (Library & { api: LibraryApi }) | (Backend & { api: BackendApi }))

export interface BackendExport extends BackendApi {
  id: string
  ecosystem: Ecosystem
  name: string
  version: string
  testCommand: string
  language?: Language
  unlisted?: boolean
  benchmarks?: {
    commit: string
    hardware: string
    runtime: string
    concurrency: number
    warmup: string | number
    rawResultsRef: string
  }[]
}
