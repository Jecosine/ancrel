import type { ReactNode } from 'react'

export interface MathExprProps {
  source: string
  display?: boolean
  fallback?: 'raw' | 'error' | ReactNode
  strict?: boolean
  ariaLabel?: string
  macros?: Record<string, string>
  onSymbolInteract?: (event: { symbol: string; kind: 'hover' | 'leave' | 'select' }) => void
  bare?: boolean
  className?: string
}

export interface ValidateLatexOptions {
  mode?: 'expression' | 'prose'
  display?: boolean
  strict?: boolean
  macros?: Record<string, string>
}

export interface LatexDiagnostic {
  message: string
  /** Zero-based character offset in the supplied source. */
  offset?: number
}

export interface LatexValidationResult {
  valid: boolean
  diagnostics: LatexDiagnostic[]
}
