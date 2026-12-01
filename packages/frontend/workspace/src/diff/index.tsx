import * as React from 'react'
import type { UnifiedDiffBlockProps, ClientFileDiff } from './types.js'

export type * from './types.js'

export const UnifiedDiffBlock = React.forwardRef<HTMLPreElement, UnifiedDiffBlockProps>(function UnifiedDiffBlock(_props, _ref) {
  return null
})

/** Computes a bounded-lookahead preview for display only. */
export function computeUnifiedDiffText(before: string, after: string, path?: string): string
export function computeUnifiedDiffText(): never {
  throw new Error('Diff preview is pending implementation')
}

export function computeClientFileDiffs(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): ClientFileDiff[]
export function computeClientFileDiffs(): never {
  throw new Error('File comparison is pending implementation')
}
