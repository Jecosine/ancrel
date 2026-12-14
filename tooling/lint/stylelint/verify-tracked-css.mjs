import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import stylelint from 'stylelint'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const defaults = ['packages/frontend/*/src/**/*.css', 'apps/docs/**/*.css', 'examples/**/*.css']
const fixtures = ['tooling/lint/fixtures/negative/**/*.css', 'tooling/catalog/fixtures/negative/N12/unknown.css']

export function checkCoverage(tracked, results, read) {
  const linted = new Set(results.filter(result => !result.ignored).map(result => result.source))
  for (const path of tracked) {
    assert(linted.has(path), 'Tracked CSS missing from Stylelint results: ' + path)
    const css = read(path)
    assert(!/stylelint-disable\b/i.test(css), 'Forbidden stylelint-disable: ' + path)
    if (/^(?:apps\/docs|examples)\//.test(path)) {
      assert(!/ac-lint-allow\b/.test(css), 'No application lint exceptions allowed: ' + path)
    }
  }
}

// The production lint command owns diagnostics. Check actual file coverage here
// (including ignores), plus the intentional violations in the negative suites.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tracked = execFileSync('git', ['ls-files', '-z', '*.css'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean)
  const globs = process.argv.slice(2)
  const { results } = await stylelint.lint({ cwd: root, ignorePath: '.gitignore', files: [...(globs.length ? globs : defaults), ...fixtures] })
  const read = path => readFileSync(join(root, path), 'utf8')
  const reports = results.map(({ source, ignored, warnings }) => ({
    source: relative(root, source).replaceAll('\\', '/'), ignored, warnings,
  }))
  checkCoverage(tracked, reports, read)
  for (const { source, warnings } of reports) {
    if (!source.startsWith('tooling/')) continue
    const match = /^(tooling\/lint\/fixtures\/negative\/[^/]+)\/(invalid|valid)\//.exec(source)
    const expected = match ? (match[2] === 'valid' ? [] : [JSON.parse(read(match[1] + '/expected.json')).ruleId]) : ['ac/known-token']
    assert.deepEqual(warnings.map(w => w.rule), expected, source)
  }
  console.log('Stylelint covered all ' + tracked.length + ' tracked CSS files with zero disable directives.')
}
