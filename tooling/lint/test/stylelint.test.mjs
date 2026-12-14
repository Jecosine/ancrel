import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import stylelint from 'stylelint'
import config from '../fixtures/stylelint.config.mjs'
import { knownTokens } from '../stylelint/index.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const css = 'packages/frontend/ui/src/card.css'
async function rules(code, filename = css, settings = config) {
  const { results } = await stylelint.lint({ code, codeFilename: join(root, filename), config: settings })
  return results[0].warnings.map(w => w.rule)
}
const block = decl => '.ac-card { ' + decl + '; }'
test('raw colors inside color properties, functions, shadows and var fallbacks', async () => {
  for (const decl of [
    'outline-color: rebeccapurple', 'color: rgb(10 11 12)', 'border: 1px solid #444',
    'background-image: linear-gradient(transparent, hsla(1, 50%, 50%, 0.5))',
    'box-shadow: 0 0 1px rgba(var(--x), 0.2)', 'fill: oklch(0.3 0.1 40)',
    'stroke: var(--ac-sys-surface-panel, PaleGreen)', 'color: hsl(15 10% 10%)',
  ]) assert.deepEqual(await rules(block(decl)), ['ac/no-raw-color'], decl)
  assert.deepEqual(await rules(block('color: inherit; border-color: currentColor; fill: url(#red); background: linear-gradient(transparent, var(--ac-sys-surface-panel))')), [])
  assert.deepEqual(await rules(block('color: light-dark(transparent, currentColor)')), [])
  assert.deepEqual(await rules(block('color: light-dark(rgba(0, 0, 0, 0), currentColor)')), ['ac/no-raw-color'])
})
test('system colors require a forced-colors branch for every matching query', async () => {
  for (const query of ['(forced-colors: active)', 'screen and (forced-colors: active)']) {
    assert.deepEqual(await rules('@media ' + query + ' { .ac-box { background: Canvas; color: CanvasText } }'), [])
  }
  for (const query of ['not (forced-colors: active)', '(forced-colors: active), print', '(forced-colors: none)']) {
    assert.deepEqual(await rules('@media ' + query + ' { .ac-box { color: ButtonText } }'), ['ac/no-raw-color'])
  }
  assert.deepEqual(await rules(block('color: AccentColor')), ['ac/no-raw-color'])
})
test('lengths and durations are tokenized, including calc operands and fallbacks', async () => {
  for (const decl of [
    'padding: 0 7px', 'margin-inline-start: 15%', 'gap: 1ch', 'border-start-start-radius: 1rem',
    'font-size: 14px', 'line-height: 1.5', 'transition-duration: 80ms', 'row-gap: var(--size)',
    'padding: calc(var(--ac-sys-space-inset) + 2px)', 'gap: var(--ac-sys-space-inset, 4px)',
    'margin: calc(7 * 3)', 'border-width: 2px', 'border-inline: 4px solid currentColor',
  ]) assert.deepEqual(await rules(block(decl)), ['ac/no-raw-dimension'], decl)
  assert.deepEqual(await rules(block('margin: 0 auto; padding: 100% var(--ac-comp-split-handle-size); gap: calc((var(--ac-sys-space-inset) * 2) / 3); border-width: 1px')), [])
})
test('token visibility and injected allowlist updates', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ancrel-vars-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const path = join(dir, 'allowlist.json')
  const settings = { ...config, rules: { ...config.rules, 'ac/known-token': [true, { allowlistPath: path }] } }
  const names = ['--ac-ref-internal', '--ac-private-local']
  assert.ok(knownTokens(undefined, path).has('--ac-sys-surface-panel'))
  await writeFile(path, JSON.stringify({ vars: names }))
  assert.deepEqual([...knownTokens(undefined, path)], names)
  for (const name of [...names, '--ac-sys-new']) {
    assert.deepEqual(await rules(block('color: var(' + name + ')'), css, settings), ['ac/known-token'])
  }
  await writeFile(path, JSON.stringify({ vars: [...names, '--ac-sys-new'] }))
  assert.deepEqual(await rules(block('color: var(--ac-sys-new); --ac-private-local: transparent; fill: var(--ac-private-local)'), css, settings), [])
  assert.deepEqual(await rules(block('background: var(--ac-sys-new, var(--ac-ref-internal))'), css, settings), ['ac/known-token'])
})
test('selector boundaries, nested pseudos, keyframes and generated CSS', async () => {
  for (const selector of ['*', 'html', 'body', ':root', '.ac-card :is(.ac-ok, button)', '& > *']) {
    assert.deepEqual(await rules(selector + ' { color: inherit }'), ['ac/no-global-selectors'], selector)
  }
  assert.deepEqual(await rules('[data-kind="button"]:focus-visible { color: inherit }'), [])
  assert.deepEqual(await rules('@keyframes enter { from { opacity: 0 } to { opacity: 1 } }'), [])
  assert.deepEqual(await rules(':where(:root) { --ac-sys-space-inset: 7px }', 'packages/frontend/tokens/dist/css/tokens.css'), [])
})
test('exception scope, expiry, and required metadata', async () => {
  const directive = '/* ac-lint-allow ac/no-raw-color -- reason: external mask owner: ui expires: '
  assert.deepEqual(await rules(block(directive + '0.3.0 */\ncolor: red;\nbackground: red')), ['ac/no-raw-color'])
  for (const version of ['0.2.0', '0.2.0-beta.1', '0.2.0+build.2', '0.0.9', 'garbage', '1.0.0-01']) {
    assert.deepEqual(await rules(block(directive + version + ' */ color: red')).then(ids => ids.sort()), ['ac/no-raw-color', 'ac/valid-exception'])
  }
  for (const meta of ['reason: owner: ui expires: 1.0.0', 'owner: ui expires: 1.0.0', 'reason: mask expires: 1.0.0', 'reason: mask owner: ui']) {
    assert.deepEqual(await rules(block('/* ac-lint-allow ac/no-raw-color -- ' + meta + ' */ color: inherit')), ['ac/valid-exception'])
  }
})

test('bottom safe area belongs to a layout spacer, never raw padding', async () => {
  assert.deepEqual(await rules(block('block-size: env(safe-area-inset-bottom, 0px)')), [])
  assert.deepEqual(await rules(block('padding-bottom: env(safe-area-inset-bottom, 0px)')), ['ac/no-raw-dimension'])
})
