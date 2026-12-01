import type { SysTokenPath, CompTokenPath } from './types.js'

export function cssVarName(path: SysTokenPath | CompTokenPath): `--ac-${string}` {
  return `--ac-${path.replaceAll('.', '-')}`
}
