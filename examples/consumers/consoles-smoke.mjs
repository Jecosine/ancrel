import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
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
  const studio = name === 'be.rsi-studio-template'
  const assets = join(directory, 'assets')
  const output = readdirSync(assets).filter(file => /\.(js|css)$/.test(file))
    .map(file => readFileSync(join(assets, file), 'utf8')).join('')
  assert.equal(output.includes('ac-ModelPicker'), studio, name + ' model dependency')
  const server = await serve(directory, { health: { profile: 'local', mode: 'local', ready: true } })
  try {
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch()
      try {
        for (const theme of ['light', 'dark']) for (const viewport of [320,390,1280,1440].map(width => ({width, height: width < 768 ? 844 : 800}))) {
          const label = [name, engine.name(), theme, viewport.width].join(' ')
          const context = await browser.newContext({ colorScheme: theme, viewport, deviceScaleFactor: 2 })
          try {
            const page = await context.newPage()
            page.setDefaultTimeout(8000)
            const errors = []
            page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
            page.on('pageerror', error => errors.push(error.message))
            if (studio) {
              await page.route(/\/api\/v1\/providers(?:\/|$)/, route => {
                const url = route.request().url()
                const json = url.endsWith('/strategy') ? {
                  locked:false,choices:[{providerId:'offline',modelId:'prompt-summary-offline-v1'}],
                } : url.endsWith('/models') ? {
                  providerId:'offline',discovery:'complete',models:[{providerId:'offline',id:'prompt-summary-offline-v1',
                    label:'Offline summary',source:'remote',capabilities:{}}],
                } : url.endsWith('/probe') ? {status:'error',error:{code:'auth',message:'Rejected'}} : [
                  {id:'offline',kind:'custom',mode:'local-daemon',label:'Offline studio',bindingId:'offline',secretState:'unconfigured'},
                  {id:'gateway',kind:'openai-compatible',mode:'backend-proxy',api:'chat-completions',
                    baseUrl:'https://gateway.example/v1',label:'Model gateway',secretState:'unconfigured'},
                ]
                return route.fulfill({json})
              })
            }
            await page.goto('http://127.0.0.1:' + server.address().port)
            await page.evaluate(theme => { document.documentElement.dataset.theme = theme }, theme)
            await expect(page.getByRole('banner')).toContainText('local')
            await expect(page.locator('[data-ac="WorkspaceShell"]')).toHaveAttribute('data-measured', '')
            // Sample the requested palette after the default dark colors finish transitioning.
            await page.evaluate(async () => {
              await document.fonts.ready
              await new Promise(resolve => requestAnimationFrame(resolve))
              // Closed details can pause a transition indefinitely. Settle it before sampling.
              for (const animation of document.getAnimations()) if (animation instanceof CSSTransition) animation.finish()
            })
            const { violations } = await new AxeBuilder({ page }).analyze()
            assert.deepEqual(violations.map(v => [v.id, v.nodes.map(n => n.target)]), [], label)
            const overflow = await page.getByRole('main').evaluate(main =>
              [document.documentElement, main].map(node => node.scrollWidth - node.clientWidth))
            assert.deepEqual(overflow, [0, 0], label)
            if (studio) {
              async function inspect(view) {
                const {violations} = await new AxeBuilder({page}).analyze()
                assert.deepEqual(violations.map(v=>[v.id,v.nodes.map(n=>n.target)]),[],label+' '+view)
                assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,label)
                if (process.env.ANCREL_SHOTS && engine===chromium && [1280,390].includes(viewport.width)) {
                  await page.screenshot({animations:'disabled',path:join(process.env.ANCREL_SHOTS,
                    ['prompt-studio',viewport.width,theme,view].join('-')+'.png')})
                }
              }
              const picker=page.getByRole('button',{name:/^Strategy model/})
              await expect(picker).toContainText('Offline summary')
              await inspect('models')
              await picker.click()
              await expect(page.getByRole('dialog')).toBeVisible()
              await inspect('picker')
              await page.keyboard.press('Escape')
              await page.getByRole('button',{name:'Manage providers'}).click()
              const edit = page.getByRole('button',{name:'Edit Model gateway'})
              // WebKit can scroll the clipped panel between pointerdown and pointerup.
              // Wait for the disclosure to expose its full contents before clicking.
              await expect.poll(() => edit.evaluate(button => {
                const clip = button.closest('.ac-DisclosureClip')
                return clip.clientHeight > 0 && clip.clientHeight === clip.scrollHeight
              })).toBe(true)
              await edit.click()
              const probe=page.getByRole('button',{name:'Test connection'})
              await probe.evaluate(el => el.scrollIntoView({block:'center'}))
              if (viewport.width < 768) {
                const methods = page.locator('.ac-ModelMethod')
                await expect(methods).toHaveText(['GET','POST'])
                assert.ok(await methods.evaluateAll(nodes=>nodes.every(el =>
                  el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)))))
              }
              await inspect('providers')
              await probe.click()
              await expect(page.getByRole('alert')).toContainText('401')
              await page.getByRole('alert').evaluate(el => el.scrollIntoView({block:'center'}))
              await inspect('diagnostic')
            }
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
      for (const slug of ['icons', 'tokens', 'ui', 'workspace', 'client-core']) {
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
