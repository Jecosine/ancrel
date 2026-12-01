import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import stylelint from 'stylelint'
import tseslint from 'typescript-eslint'
import { parseException } from './exceptions.mjs'
import eslintPlugin from './eslint/index.js'
import stylePlugins from './stylelint/index.js'

const root = fileURLToPath(new URL('../../', import.meta.url))
const styleRules = stylePlugins.map(plugin => plugin.ruleName).filter(id => id !== 'ac/valid-exception')
const scriptRules = Object.keys(eslintPlugin.rules).filter(id => id !== 'valid-exception').map(id => 'ac/' + id)
const paths = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
const entries = []
function collect(file, line, text, rules) {
  const directive = parseException(text, rules)
  if (directive) entries.push({ file, line, ...directive })
}

for (const file of paths.split('\0').sort()) {
  if (!/\.(?:css|[cm]?[jt]s|[jt]sx)$/.test(file) || file.startsWith('tooling/lint/fixtures/negative/')) continue
  const path = join(root, file)
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue
  const code = readFileSync(path, 'utf8')
  if (!code.includes('ac-lint-allow')) continue
  if (file.endsWith('.css')) {
    // Use the same comment AST as the lint rule, so examples inside quoted
    // strings can never create entries in the CI exception list.
    const inventory = stylelint.createPlugin('ac/inventory', () => root => {
      root.walkComments(c => collect(file, c.source.start.line, c.text, styleRules))
    })
    const { errored, report } = await stylelint.lint({ code, codeFilename: path, config: { plugins: [inventory], rules: { 'ac/inventory': true } } })
    if (errored) throw new Error(report)
  } else {
    const { ast } = tseslint.parser.parseForESLint(code, { filePath: path, comment: true, loc: true, jsx: true })
    for (const comment of ast.comments) {
      if (comment.type === 'Block') collect(file, comment.loc.start.line, comment.value, scriptRules)
    }
  }
}
console.log('Design lint exceptions: ' + entries.length)
for (const entry of entries) console.log(JSON.stringify(entry))
process.exitCode = entries.some(entry => entry.error) ? 1 : 0
