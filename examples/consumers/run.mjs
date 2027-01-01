import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { serve } from './serve.mjs'
import { smokeConsoles } from './consoles-smoke.mjs'

const fixtures = import.meta.dirname
const root = resolve(fixtures, '../..')
const destination = join(root, '.release/tarballs')
const versions = new Map()
const packages = ['icons', 'tokens', 'ui', 'workspace', 'client-core', 'math', 'flow']
const vite = 'vite-tw3-react18'
const next = 'next-tw4-react19'
const editorial = 'editorial'

function run(cwd, ...args) {
  console.log('>', ...args)
  execFileSync('pnpm', args, {
    cwd, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
  })
}

async function pack() {
  await mkdir(destination, { recursive: true })
  run(root, ...packages.flatMap(name => ['--filter', '@ancrel/' + name]), 'run', 'build')
  const tarballs = {}
  for (const name of packages) {
    const dir = join(root, 'packages/frontend', name)
    const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
    versions.set(manifest.name, manifest.version)
    run(dir, 'pack', '--pack-destination', destination)
    const archive = join(destination, 'ancrel-' + name + '-' + manifest.version + '.tgz')
    tarballs[manifest.name] = 'file:' + archive
    run(root, 'exec', 'publint', archive)
    if (name === 'client-core') {
      execFileSync(process.execPath, [join(fixtures, 'snapshots/run.mjs'), archive], { stdio: 'inherit' })
    }
    // Match the published JS contract: ESM packages plus the dual-format v3 preset.
    run(root, 'exec', 'attw', archive, '--profile', 'esm-only', '--entrypoints',
      '.', ...(name === 'client-core' ? ['./snapshots'] : []),
      ...(name === 'icons' ? ['./model'] : []),
      ...(name === 'flow' ? ['./core'] : []),
      ...(name === 'workspace' ? Object.keys(manifest.exports).filter(key => key.startsWith('./') && !key.endsWith('.css')) : []))
    if (name === 'tokens') {
      run(root, 'exec', 'attw', archive, '--profile', 'node16', '--entrypoints', './tailwind-v3')
    }
  }
  return tarballs
}

async function install(dir, name, tarballs, reactSource) {
  const generated = new Set(['node_modules', '.turbo', 'dist', '.next', 'out', 'next-env.d.ts'])
  await cp(join(fixtures, name), dir, {
    recursive: true, filter: path => !generated.has(basename(path)) && !path.endsWith('.tsbuildinfo'),
  })
  const file = join(dir, 'package.json')
  const manifest = JSON.parse(await readFile(file, 'utf8'))
  if (name === editorial) {
    const pins = JSON.parse(await readFile(join(fixtures, reactSource, 'package.json'), 'utf8'))
    for (const lib of ['react', 'react-dom']) {
      manifest.dependencies[lib] = pins.dependencies[lib]
      manifest.devDependencies['@types/' + lib] = pins.devDependencies['@types/' + lib]
    }
    tarballs = Object.fromEntries(['@ancrel/icons', '@ancrel/tokens', '@ancrel/ui', '@ancrel/workspace'].map(pkg => [pkg, tarballs[pkg]]))
  }
  for (const pkg of Object.keys(tarballs)) assert.equal(manifest.dependencies[pkg], versions.get(pkg), name + ' pin for ' + pkg)
  Object.assign(manifest.dependencies, tarballs)
  manifest.pnpm = {
    overrides: {
      '@ancrel/icons': tarballs['@ancrel/icons'],
      '@ancrel/ui>@ancrel/icons': tarballs['@ancrel/icons'],
      '@ancrel/workspace>@ancrel/icons': tarballs['@ancrel/icons'],
      '@ancrel/workspace>@ancrel/ui': tarballs['@ancrel/ui'],
      ...(tarballs['@ancrel/flow'] ? { '@ancrel/flow>@ancrel/icons': tarballs['@ancrel/icons'] } : {}),
    },
  }
  await writeFile(file, JSON.stringify(manifest, null, 2))
  run(dir, 'install', '--ignore-workspace', '--prefer-offline', '--no-frozen-lockfile', '--strict-peer-dependencies')
  run(dir, 'why', 'react')

  for (const pkg of Object.keys(tarballs)) {
    const installed = await realpath(join(dir, 'node_modules', pkg, 'package.json'))
    assert.ok(installed.startsWith(dir + sep), 'Expected isolated tarball for ' + pkg)
    assert.equal(JSON.parse(await readFile(installed, 'utf8')).version, versions.get(pkg))
  }
  const consumer = createRequire(file)
  const graph = execFileSync('pnpm', ['list', 'react', '--depth', 'Infinity', '--parseable'], {
    cwd: dir, encoding: 'utf8',
  })
  const copies = graph.trim().split(/\r?\n/).filter(path => basename(path) === 'react')
  assert.equal(new Set(await Promise.all(copies.map(path => realpath(path)))).size, 1,
    'expected one installed copy of React in the entire dependency graph')
  const react = await realpath(consumer.resolve('react'))
  assert.equal(consumer('react').version, manifest.dependencies.react)
  for (const dependency of ['react-dom', '@ancrel/icons', '@ancrel/math', '@ancrel/flow', '@ancrel/ui', '@ancrel/workspace']) {
    if (!manifest.dependencies[dependency]) continue
    const installed = await realpath(join(dir, 'node_modules', dependency, 'package.json'))
    assert.ok(installed.startsWith(dir + sep), dependency + ' must be installed in the isolated fixture')
    assert.equal(await realpath(createRequire(installed).resolve('react')), react, dependency + ' React copy')
  }
  if (name === vite) {
    const { default: config } = await import(pathToFileURL(join(dir, 'tailwind.config.js')))
    assert.deepEqual(config.content, ['./index.html', './src/**/*.{ts,tsx}'])
    assert.equal(config.corePlugins.preflight, true)
  } else if (name === next) {
    const css = await readFile(join(dir, 'app/globals.css'), 'utf8')
    assert.doesNotMatch(css, /@(?:source|config)\b|node_modules/)
    assert.match(css, /@import\s+"tailwindcss";/)
  }
  await cp(join(fixtures, 'responsive-api.tsx'), join(dir, name === next ? 'app' : 'src', 'responsive-api.tsx'))
  run(dir, 'run', 'typecheck')
  run(dir, 'run', 'build')
}

async function checkScope(scope, theme) {
  const colors = await scope.evaluate((el) => {
    // Resolve custom properties to the browser's canonical computed color syntax.
    const probe = el.appendChild(document.createElement('span'))
    function resolveColor(property) {
      probe.style.backgroundColor = 'var(' + property + ')'
      return getComputedStyle(probe).backgroundColor
    }
    try {
      return { accent: resolveColor('--ac-sys-action-accent'), panel: resolveColor('--ac-sys-surface-panel') }
    } finally {
      probe.remove()
    }
  })
  await expect(scope).toHaveCSS('color-scheme', theme)
  for (const color of Object.values(colors)) assert.match(color, /^rgb\(/, 'expected opaque theme color')
  const button = scope.locator('button.ac-Button[data-variant="primary"]')
  await expect(button).toHaveCSS('background-color', colors.accent)
  await expect(button).toHaveCSS('margin-top', '16px')
  await expect(scope.locator('div.bg-ac-panel')).toHaveCSS('background-color', colors.panel)
  await expect(scope.getByRole('table')).toHaveCSS('background-color', colors.panel)
  await expect(scope.locator('.ac-UnifiedDiffBlock [data-kind="add"]')).toHaveText('+passed')
  const math = scope.locator('[data-ac="MathExpr"]')
  await expect(math.locator('math')).toHaveCount(1)
  await expect(math.locator('.katex-html')).toBeVisible()
  assert.ok(await math.evaluate(async () => (await document.fonts.load('1em KaTeX_Main')).some(face => face.status === 'loaded')))
  const badge = scope.locator('[data-ac="StatusBadge"]')
  await expect(badge.getByText('Passed', { exact: true })).toBeVisible()
  await expect(badge.locator('svg')).toBeVisible()
  return colors
}

async function narrow(page) {
  const main = await page.getByRole('main').elementHandle()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('[data-layout="workbench"]')).toHaveAttribute('data-narrow', '')
  const checks = page.getByRole('navigation', { name: 'Navigation' }).getByRole('link', { name: 'Checks' })
  await expect(checks).toBeInViewport()
  await checks.focus()
  await checks.press('Enter')
  await expect(page).toHaveURL(/#checks$/)
  assert.ok(await main.evaluate(node => node === document.querySelector('main')))
  await expect(page.locator('#checks').getByRole('status')).toHaveText('24 checks passed')
}

async function inspectGuide(page) {
  await expect(page.getByRole('navigation', { name: 'Project' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'On this page' })).toBeVisible()
  await expect(page.getByText('Branch')).toBeVisible()
  await expect(page.getByText('pnpm install --frozen-lockfile')).toBeVisible()
  await page.getByRole('button', { name: 'Other checks' }).click()
  await page.getByRole('button', { name: 'Lint' }).click()
  await page.getByRole('radio', { name: 'Code', exact: true }).check()
  await expect(page.getByText('pnpm test')).toBeVisible()
  await page.getByRole('radio', { name: 'Preview', exact: true }).check()
  await expect(page.getByRole('status')).toHaveText('Lint queued')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Details' }).click()
  await expect(page.getByRole('dialog').getByRole('link', { name: 'Install' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('status')).toHaveText('Lint queued')
}

async function inspect(browser, dir, name) {
  const server = await serve(join(dir, name === next ? 'out' : 'dist'))
  try {
    const page = await browser.newPage()
    try {
      await page.goto('http://127.0.0.1:' + server.address().port)
      if (name === editorial) {
        await inspectGuide(page)
        return
      }
      await expect(page.locator('[data-ac="ActivityRail"]')).toBeVisible()
      const outer = page.locator('#checks')
      const first = await checkScope(outer, name === vite ? 'light' : 'dark')
      let second
      if (name === vite) {
        await page.getByRole('button', { name: 'Toggle dark mode' }).click()
        await expect(page.locator('html')).toHaveClass(/\bdark\b/)
        second = await checkScope(outer, 'dark')
      } else {
        second = await checkScope(page.locator('[data-theme="dark"] [data-theme="light"]'), 'light')
      }
      await outer.getByRole('button', { name: 'Review build' }).click()
      await expect(outer.getByRole('status')).toHaveText('24 checks passed')
      assert.notEqual(first.accent, second.accent)
      assert.notEqual(first.panel, second.panel)
      await narrow(page)
      console.log(name, 'passed both theme scopes', first, second)
    } finally {
      await page.close()
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

// Same esbuild target, peer exclusions and gzip flags as the pre-model release.
// Bundle CSS independently so a shared import cannot disappear in JS tree shaking.
function checkWorkspaceSize(directory) {
  function measure(route, input, baseline) {
    const bundle = execFileSync(join(directory, 'node_modules/.bin/esbuild'), [
      '--loader=' + (route.endsWith('.css') ? 'css' : 'tsx'), '--bundle', '--format=esm',
      '--platform=browser', '--target=es2022', '--jsx=automatic', '--external:react',
      '--external:react-dom', '--minify', '--legal-comments=none',
    ], { cwd: directory, input })
    const compressed = execFileSync('gzip', ['-9', '-nc'], { input: bundle })
    console.log(route, bundle.length, 'bytes raw', compressed.length, 'bytes gzip')
    if (baseline) {
      // Apple and GNU gzip produce different streams for identical input.
      assert.equal(bundle.length, baseline, route + ' bundle drift')
      if (route === 'markdown') {
        assert.ok(bundle.length <= 7679 && compressed.length <= 3299, 'Markdown budget exceeded')
      }
      assert.doesNotMatch(bundle.toString(), /ac-ModelPicker|ac-ModelOverlay|ac-ModelTrigger/)
    }
    return bundle
  }
  // RegionOverlay adds 98 bytes of external React imports to the UI barrel. Its SVG code must still tree-shake.
  const rootBundle = measure('root', 'export * from "@ancrel/workspace"', 113242)
  assert.doesNotMatch(rootBundle.toString(), /ac-ChoiceGroup|ac-SegmentedControl|ac-Slider|ac-RegionOverlay/)
  measure('markdown', 'import { SimpleMarkdown } from "@ancrel/workspace/markdown"; ' +
    'export function Article({text}) { return <SimpleMarkdown source={text}/> }', 7548)
  measure('styles.css', '@import "@ancrel/workspace/styles.css";', 76315)
  const composer = measure('composer', 'export {ChatComposer} from "@ancrel/workspace"')
  assert.doesNotMatch(composer.toString(), /ac-CollapsibleSplit|ac-WorkDispatchTree|ac-ScopePolicyMatrix|ac-ExecutionTracePanel/)
  const model = measure('model', 'export * from "@ancrel/workspace/model"')
  const picker = measure('picker', 'export {ModelPicker} from "@ancrel/workspace/model"')
  assert.ok(picker.length < model.length)
  assert.doesNotMatch(picker.toString(), /Save provider/)
  assert.match(measure('model/styles.css', '@import "@ancrel/workspace/model/styles.css";').toString(), /ac-ModelPicker/)
  measure('composer + model', 'export {ChatComposer} from "@ancrel/workspace"; export * from "@ancrel/workspace/model"')
}

const tarballs = await pack()
await smokeConsoles(destination)
const browser = await chromium.launch()
try {
  for (const [name, source] of [[vite], [next], [editorial, vite], [editorial, next]]) {
    const dir = await realpath(await mkdtemp(join(tmpdir(), name + '-')))
    try {
      assert.ok(!dir.startsWith(root + sep), 'fixture must be outside the repository')
      await install(dir, name, tarballs, source)
      if (name === vite) {
        checkWorkspaceSize(dir)
        execFileSync('pnpm', ['exec', 'vitest', 'run', '--config', 'examples/consumers/rsi-vectors/vitest.config.ts'], {
          cwd: root, stdio: 'inherit', env: { ...process.env, ANCREL_CONSUMER_DIR: dir },
        })
      }
      await inspect(browser, dir, name)
      if (source) console.log(name, 'passed with React from', source)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
} finally {
  await browser.close()
}
