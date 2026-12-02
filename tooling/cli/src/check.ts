import { readdir, readFile } from 'node:fs/promises'
import { join, matchesGlob } from 'node:path'
import { parse } from '@babel/parser'
import postcss from 'postcss'
import type { Node as CssNode, Rule } from 'postcss'
import { compare } from './contract.js'
import type { CliDiagnostic } from './contract.js'
import type { Catalog, Token } from './snapshot.js'
import { hasRawColorOverride } from './raw-color.js'
import { inForcedColors } from '#color-context'

interface SyntaxNode {
  type: string
  value?: string
  loc?: { start: { line: number } }
  source?: SyntaxNode
  argument?: SyntaxNode
  expression?: SyntaxNode
  callee?: { type?: string; name?: string }
  arguments?: SyntaxNode[]
}
const skipped = new Set(['node_modules', 'dist', '.next', 'build', 'out', '.git'])
function targeted(node: CssNode): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === 'rule' && /(?:\.ac-[\w-]+|\[\s*data-ac(?:[\w-]*)(?=[\s~|^$*=\]]))/.test((parent as Rule).selector)) return true
  }
  return false
}
function publicExport(path: string, keys: string[]) {
  if (path.split('/').some(part => ['..', '.', 'node_modules'].includes(part))) return false
  const key = './' + path
  return keys.some(pattern => {
    const star = pattern.indexOf('*')
    return star < 0 ? pattern === key : key.startsWith(pattern.slice(0, star)) && key.endsWith(pattern.slice(star + 1))
  })
}

export async function scan(project: string, index: Catalog, tokens: Token[], ignore: string[], strict: boolean) {
  const diagnostics: CliDiagnostic[] = []
  const known = new Set(tokens.map(t => t.cssVar))
  let files = 0
  async function walk(relative: string) {
    for (const entry of await readdir(join(project, relative), { withFileTypes: true })) {
      const file = relative ? relative + '/' + entry.name : entry.name
      if (ignore.some(pattern => file === pattern || matchesGlob(file, pattern))) continue
      if (entry.isDirectory() && !skipped.has(entry.name)) await walk(file)
      if (!entry.isFile() || !/\.(?:[cm]?[jt]sx?|css)$/.test(file)) continue
      files++
      const text = await readFile(join(project, file), 'utf8')
      function report(code: string, message: string, line: number, hint: string, warning = false) {
        diagnostics.push({ code, severity: warning ? 'warning' : 'error', message, file, line, hint })
      }
      function checkImport(specifier: string, line: number) {
        const match = /^(@ancrel\/[^/]+)\/(.+)$/.exec(specifier)
        if (!match) return
        const [, name, path] = match
        if (/^(src|dist)(\/|$)/.test(path) || !publicExport(path, index.packages[name]?.exports ?? [])) {
          report('AC_DEEP_IMPORT', 'Disallowed import ' + specifier + ' from ' + name + '.', line,
            'Use a public entrypoint from ancrel show <id> --section api.')
        }
      }
      function checkTokens(value: string, line: number) {
        for (const [offset, part] of value.split('\n').entries()) {
          for (const token of new Set(part.match(/--ac-[\w-]+/g))) {
            if (!known.has(token)) report('AC_UNKNOWN_TOKEN', 'Unknown token ' + token + '.', line + offset,
              'Look up a public CSS variable with ancrel tokens.')
          }
        }
      }
      try {
        if (file.endsWith('.css')) {
          const css = postcss.parse(text, { from: file })
          css.walkAtRules(rule => {
            const line = rule.source?.start?.line ?? 1
            if (rule.name === 'import') {
              const spec = /^(?:url\(\s*)?["']?(@ancrel\/[^'")\s;]+)/.exec(rule.params)
              if (spec) checkImport(spec[1], line)
            }
            checkTokens(rule.params, line)
          })
          css.walkDecls(decl => {
            const line = decl.source?.start?.line ?? 1
            checkTokens(decl.prop + decl.raws.between + decl.value, line)
            if (targeted(decl) && hasRawColorOverride(decl.prop, decl.value, inForcedColors(decl))) {
              report('AC_RAW_COLOR_OVERRIDE', 'Literal color in ' + decl.prop + ' on an Ancrel selector.', line,
                'Use a released color token.', !strict)
            }
          })
        } else {
          const ast = parse(text, { sourceType: 'unambiguous', createImportExpressions: true,
            plugins: ['typescript', ...(/(?:\.jsx?|\.tsx)$/.test(file) ? ['jsx' as const] : []), 'decorators-legacy'] })
          function visit(value: unknown) {
            if (!value || typeof value !== 'object') return
            if (Array.isArray(value)) { value.forEach(visit); return }
            const n = value as SyntaxNode
            let spec
            if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(n.type)) spec = n.source
            if (n.type === 'TSImportType') spec = n.argument
            if (n.type === 'TSExternalModuleReference') spec = n.expression
            if (n.type === 'CallExpression' && n.callee?.name === 'require') spec = n.arguments?.[0]
            if (spec?.type === 'StringLiteral' && spec.value) checkImport(spec.value, spec.loc?.start.line ?? 1)
            if (n.type === 'StringLiteral' && n.value) checkTokens(n.value, n.loc?.start.line ?? 1)
            if (n.type === 'TemplateElement') checkTokens((value as { value: { raw: string } }).value.raw, n.loc?.start.line ?? 1)
            for (const [key, child] of Object.entries(value)) if (!['loc', 'tokens', 'comments'].includes(key)) visit(child)
          }
          visit(ast.program)
        }
      } catch (err) {
        const e = err as Error & { loc?: { line: number }; line?: number }
        report('AC_SOURCE_INVALID', 'Cannot parse source: ' + e.message, e.line ?? e.loc?.line ?? 1, 'Correct the source syntax or configure ignore.')
      }
    }
  }
  await walk('')
  diagnostics.sort((a, b) => compare(a.file!, b.file!) || a.line! - b.line! || compare(a.code, b.code) || compare(a.message, b.message))
  return { files, diagnostics }
}
