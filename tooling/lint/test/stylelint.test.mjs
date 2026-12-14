import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import stylelint from 'stylelint'
import { checkCoverage } from '../stylelint/verify-tracked-css.mjs'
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
  assert.throws(() => knownTokens(undefined, path), /pnpm --filter @ancrel\/tokens build/)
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

test('local names require clean definitions in this file, including overrides and transitive references', async () => {
  for (const file of [css, 'apps/docs/app/styles.css', 'examples/foo/example.css']) {
    for (const value of ['11px', '1rem', 'calc(var(--ac-sys-space-inset) + 1em)', 'var(--ac-sys-space-inset, 11px)']) {
      const warnings = await rules(block('--header-height: ' + value + '; --ac-private-x: var(--header-height); padding: var(--ac-private-x)'), file)
      assert.ok(warnings.includes('ac/no-raw-dimension'))
      assert.ok(warnings.includes('ac/known-token'))
    }
    for (const value of ['var(--ac-private-x)', 'var(--ac-sys-unknown)', 'var(--missing)', '#eee']) {
      assert.ok((await rules(block('--ac-private-x: ' + value + '; color: var(--ac-private-x)'), file)).includes('ac/known-token'))
    }
    assert.ok((await rules('.a { --ac-private-x: 0 } .b { --ac-private-x: 2px; gap: var(--ac-private-x) }', file)).includes('ac/known-token'))
    assert.deepEqual(await rules(block('padding: var(--ac-private-x); --ac-private-x: calc(var(--local) / 2); --local: var(--ac-sys-space-inset)'), file), [])
    assert.deepEqual(await rules(block('color: var(--ac-private-x)'), file), ['ac/known-token'])
  }
})

test('font shorthand and custom dimensions distinguish literals from weights, track ratios and token math', async () => {
  for (const decl of ['font: 500 13px/1.4 sans-serif', 'font: 1em serif', 'font: var(--ac-sys-space-inset, 2rem) serif',
    '--ac-private-stage-radius: 11px', '--header-height: 52px', '--x: minmax(2rem, 1fr)']) {
    assert.deepEqual(await rules(block(decl)), ['ac/no-raw-dimension'], decl)
  }
  assert.deepEqual(await rules(block('font: 500 var(--ac-sys-space-inset)/1.4 serif; --cols: 10% minmax(0, 1fr) auto; border: 1px solid currentColor')), [])
})

test('all component packages require named selectors, apps require every branch to be anchored', async () => {
  for (const selector of ['.host h2', ':where(.a, button)', ':hover', '#only', '[data-x] *']) {
    assert.deepEqual(await rules(selector + ' { color: inherit }', 'packages/frontend/new/src/a.css'), ['ac/no-global-selectors'])
  }
  for (const file of ['apps/docs/styles.css', 'examples/demo/index.css']) {
    for (const selector of ['.ac-prose h2', '.ac-solver-console td', '.ac-docs-html[data-theme] *', '[data-theme] body',
      ':is(.a, :where(.b, [data-x])) h2, .c table', '.ac-NavTreeExample li']) {
      assert.deepEqual(await rules(selector + ' { color: inherit }', file), [], selector)
    }
    for (const selector of ['html', 'body', '*', ':root', '[title] h1', 'header .a', '.a, input', ':is(.a, :where(.b, table))',
      '.a :where(.b, section)', '.ac-shell', '.a .ac-shell-content', '.a :is(.ac-rail-item, .b)', '.ac-drawer', '.ac-nav-tree',
      '.a[class*="ac-split"]', '.a .ac-WorkspaceShell-body', '.a .ac-WorkspaceShell-internal', '.a .ac-NavTree-item', '.a .ac-Button']) {
      assert.deepEqual(await rules(selector + ' { color: inherit }', file), ['ac/no-global-selectors'], selector)
    }
  }
})

test('app and example selectors cannot target component structure through attributes', async () => {
  for (const file of ['apps/docs/app/styles.css', 'examples/demo/index.css']) {
    for (const selector of ['.app [data-ac="WorkspaceShell"]', '[data-pane=left]', '.app:has([DATA-PANE])',
      '.app [class*="ac-"]', '.app [class*="WorkspaceShell"]', '.app [class*="showcasestage" i]',
      '.app [class^="ac-"]', '.app [class$="NavTree"]', '.app [class~="ac-Button"]']) {
      assert.deepEqual(await rules(selector + ' { display: none }', file), ['ac/no-global-selectors'], selector)
    }
    for (const selector of ['.app textarea:not([class])', '.app [class*="ac-docs-"]', '.app [data-accent]', '.app [data-panel]']) {
      assert.deepEqual(await rules(selector + ' { color: inherit }', file), [], selector)
    }
  }
  assert.deepEqual(await rules('.ac-card [data-pane=left] { display: flex }'), [])
})

test('coverage rejects ignored, uncovered and disabled CSS including fixtures', () => {
  const source = 'apps/docs/x.css'
  for (const results of [[], [{ source, ignored: true }]]) assert.throws(() => checkCoverage([source], results, () => ''), /missing/)
  for (const text of ['/* stylelint-disable-next-line */', '/* ac-lint-allow */']) {
    assert.throws(() => checkCoverage([source], [{ source }], () => text))
  }
  checkCoverage([source], [{ source }], () => '.x {}')
})
