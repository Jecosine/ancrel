import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, expect, webkit } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { serve } from './serve.mjs'

const root = resolve(import.meta.dirname, '../..')
const ignored = new Set(['node_modules', '.packages', 'dist', '.turbo', 'pnpm-lock.yaml'])
const read = file => JSON.parse(readFileSync(file, 'utf8'))

async function inspectConsole(name, directory) {
  const server = await serve(directory, { health: { profile: 'local', mode: 'local', ready: true } })
  try {
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch()
      try {
        for (const theme of ['light', 'dark']) for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
          const label = [name, engine.name(), theme, viewport.width].join(' ')
          const context = await browser.newContext({ colorScheme: theme, viewport })
          try {
            const page = await context.newPage()
            const errors = []
            page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
            page.on('pageerror', error => errors.push(error.message))
            await page.goto('http://127.0.0.1:' + server.address().port)
            await page.evaluate(theme => { document.documentElement.dataset.theme = theme }, theme)
            await expect(page.getByRole('banner')).toContainText('local')
            await expect(page.locator('[data-ac="WorkspaceShell"]')).toHaveAttribute('data-measured', '')
            // Sample the requested palette after the default dark colors finish transitioning.
            await page.evaluate(async () => {
              await document.fonts.ready
              await new Promise(resolve => requestAnimationFrame(resolve))
              await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
            })
            const { violations } = await new AxeBuilder({ page }).analyze()
            assert.deepEqual(violations.map(v => [v.id, v.nodes.map(n => n.target)]), [], label)
            const overflow = await page.getByRole('main').evaluate(main =>
              [document.documentElement, main].map(node => node.scrollWidth - node.clientWidth))
            assert.deepEqual(overflow, [0, 0], label)
            assert.deepEqual(errors, [], label)
            console.log(label, 'passed axe, errors and overflow checks')
          } finally {
            await context.close()
          }
        }
      } finally {
        await browser.close()
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

export async function smokeConsoles(tarballs) {
  for (const name of ['be.rsi-studio-template', 'be.rsi-solver-starter']) {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), name + '-')))
    try {
      cpSync(join(root, 'examples', name, 'console'), cwd, {
        recursive: true, filter: path => !ignored.has(basename(path)) && !path.endsWith('.tgz'),
      })
      const env = { ...process.env, ANCREL_ROOT: root }
      if (tarballs) env.ANCREL_TARBALL_DIR = tarballs
      else delete env.ANCREL_TARBALL_DIR
      execFileSync('sh', ['install.sh'], { cwd, env, stdio: 'inherit' })
      const installed = new Map()
      for (const slug of ['tokens', 'ui', 'workspace', 'client-core']) {
        const { name, version } = read(join(root, 'packages/frontend', slug, 'package.json'))
        const file = realpathSync(join(cwd, 'node_modules', name, 'package.json'))
        assert.ok(file.startsWith(cwd + sep), 'External package ' + name)
        assert.equal(read(file).name, name)
        assert.equal(read(file).version, version)
        installed.set(name, file)
      }
      // Walk dependencies and peers too. Matching version strings alone can hide duplicate copies.
      for (const file of installed.values()) {
        const pkg = read(file)
        for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
          if (!dep.startsWith('@ancrel/')) continue
          const entry = createRequire(file).resolve.paths(dep).find(base => existsSync(join(base, dep, 'package.json')))
          assert.ok(entry, 'Missing ' + dep + ' for ' + pkg.name)
          assert.equal(realpathSync(join(entry, dep, 'package.json')), installed.get(dep))
        }
      }
      execFileSync('pnpm', ['build'], { cwd, stdio: 'inherit' })
      console.log(name, 'clean install and build passed')
      await inspectConsole(name, join(cwd, 'dist'))
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await smokeConsoles()
