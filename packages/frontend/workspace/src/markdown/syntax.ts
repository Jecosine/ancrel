import type { ReactNode } from 'react'

interface Token {
  expression: string
  display?: boolean
  end: number
}

export interface Syntax {
  multiline(lines: string[]): ReactNode[]
  inline(text: string, code: Map<number, { width: number; close?: number }>): ReadonlyMap<number, Token> | undefined
  startsBlock(line: string): boolean
  block(lines: string[], start: number): Token | undefined
  render(token: Token): ReactNode
}
