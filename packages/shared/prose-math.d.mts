export function codeSpans(text: string): Map<number, { width: number; close?: number }>
export function readDisplay(lines: string[], start: number): { expression: string; end: number } | undefined
export function lineMath(text: string, spans: ReturnType<typeof codeSpans>, unclosed?: (index: number) => void):
  Map<number, { expression: string; display: boolean; end: number }>
