import katex from 'katex'
import { codeSpans } from '../../../../shared/code-spans.mjs'
import { lineMath, readDisplay } from '../../../../shared/prose-math.mjs'
import type { LatexDiagnostic, LatexValidationResult, ValidateLatexOptions } from './types.js'

export const symbolId = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/

export function typeset(source: string, { display, strict, macros }: ValidateLatexOptions) {
  return katex.renderToString(source, {
    displayMode: display, output: 'htmlAndMathml', throwOnError: true,
    strict: strict ? 'error' : 'ignore', maxSize: 100,
    // KaTeX can mutate this dictionary with \gdef. Each expression has its own scope.
    macros: { ...macros },
    trust(context) {
      if (context.command === '\\htmlData' && Object.keys(context.attributes).length === 1 &&
          symbolId.test(context.attributes['data-ac-symbol'] ?? '')) return true
      throw new Error('Unsupported LaTeX command: ' + context.command)
    },
  })
}

export function diagnostic(error: unknown, offset = 0): LatexDiagnostic {
  const message = error instanceof Error ? error.message : String(error)
  return error instanceof katex.ParseError && Number.isInteger(error.position)
    ? { message, offset: offset + error.position } : { message, offset }
}

export function validateLatex(source: string, options: ValidateLatexOptions = {}): LatexValidationResult {
  const diagnostics: LatexDiagnostic[] = []
  function validate(expression: string, display: boolean, offset: number) {
    try { typeset(expression, { ...options, display }) }
    catch (error) { diagnostics.push(diagnostic(error, offset)) }
  }
  if (options.mode === 'prose') {
    const lines = source.split('\n')
    const offsets: number[] = []
    let offset = 0
    for (const line of lines) { offsets.push(offset); offset += line.length + 1 }
    let fence: RegExp | undefined
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (fence) { if (fence.test(line)) fence = undefined; continue }
      const open = /^\s*(`{3,}|~{3,})/.exec(line)
      if (open) { fence = new RegExp('^\\s*' + open[1][0] + '{' + open[1].length + ',}\\s*$'); continue }
      if (!line.includes('$')) continue
      const block = readDisplay(lines, i)
      if (block) {
        const afterOpen = offsets[i] + line.indexOf('$$') + 2
        validate(block.expression, true, source.indexOf(block.expression, afterOpen))
        i = block.end - 1
        continue
      }
      const expressions = lineMath(line, codeSpans(line), start => {
        diagnostics.push({ message: 'Unmatched math delimiter', offset: offsets[i] + start })
      })
      for (const [start, math] of expressions) {
        validate(math.expression, math.display, offsets[i] + start + (math.display ? 2 : 1))
      }
    }
  } else validate(source, Boolean(options.display), 0)
  return { valid: !diagnostics.length, diagnostics }
}
