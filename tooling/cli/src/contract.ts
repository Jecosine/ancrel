export type CliExitCode = 0 | 1 | 2
export interface CliDiagnostic {
  code: string
  severity: 'error' | 'warning'
  message: string
  file?: string
  line?: number
  hint?: string
  suggestions?: string[]
}
export interface CliSourceInfo {
  mode: 'dir' | 'http' | 'cache'
  location: string
  verifiedSha256: boolean
}
export interface CliEnvelope<T = unknown> {
  schemaVersion: 'ancrel.cli.v1'
  ok: boolean
  command: string
  release: string | null
  source: CliSourceInfo | null
  data: T
  diagnostics: CliDiagnostic[]
  exitCode: CliExitCode
}

/** One newline-terminated JSON document on stdout for every agent invocation. */
export function formatEnvelope(envelope: CliEnvelope): string {
  return JSON.stringify(envelope, null, 2) + '\n'
}

export class CliError extends Error {
  constructor(readonly exitCode: 1 | 2, readonly diagnostic: CliDiagnostic) {
    super(diagnostic.message)
  }
}
export function fail(code: string, message: string, hint?: string, exitCode: 1 | 2 = 2): never {
  throw new CliError(exitCode, { code, severity: 'error', message, ...(hint && { hint }) })
}
export function usage(message: string): never {
  return fail('AC_USAGE', message, 'Run ancrel --help for usage.', 1)
}
export const versionPattern = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
export const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
