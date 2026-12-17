import { resolveReleaseVersion } from '../../../../../tooling/catalog/release.mjs'
import { expect, test } from '@playwright/test'
import { runAxe } from '../../../e2e/axe-tier'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'

const release = resolveReleaseVersion()
const { items }: { items: { id: string; layer: string }[] } = JSON.parse(readFileSync('../../.release/' + release + '/registry.json', 'utf8'))
const playgrounds = items.filter(item => item.layer === 'frontend').map(item => 'playground/' + item.id + '/')

test('edits live props, restores a shared URL, and exercises native states', async ({ page }) => {
  await page.goto('playground/fe.button/?variant=primary&theme=light&density=compact')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const sample = page.locator('.ac-play-specimen').first()
  const button = sample.getByRole('button')
  await expect(button).toHaveAttribute('data-variant', 'primary')
  await expect(sample).toHaveAttribute('data-theme', 'light')
  await expect(sample).toHaveAttribute('data-density', 'compact')
  await page.getByRole('combobox', { name: 'variant', exact: true }).selectOption('danger')
  await page.getByLabel('loadingLabel', { exact: true }).fill('Publishing')
  await page.getByRole('checkbox', { name: 'loading', exact: true }).check()
  await expect(button).toBeDisabled()
  await expect(button).toHaveAccessibleName('Publishing')
  await expect(page.getByLabel('Live source')).toContainText('variant={"danger"}')
  await page.reload()
  await expect(button).toHaveAttribute('data-variant', 'danger')
  await expect(button).toBeDisabled()
  const matrix = page.getByRole('region', { name: 'State matrix specimens' })
  const row = matrix.getByRole('row').nth(1)
  await expect(row.getByRole('button').nth(4)).toBeDisabled()
  await expect(row.getByRole('button').nth(5)).toHaveAttribute('aria-busy', 'true')
  const hover = row.getByRole('button').nth(1)
  await hover.hover()
  expect(await hover.evaluate(el => el.matches(':hover'))).toBe(true)
  const focus = row.getByRole('button').nth(2)
  await focus.focus()
  await page.keyboard.press('ArrowRight')
  expect(await focus.evaluate(el => el.matches(':focus-visible'))).toBe(true)
  const active = row.getByRole('button').nth(3)
  await active.hover()
  await page.mouse.down()
  expect(await active.evaluate(el => el.matches(':active'))).toBe(true)
  await page.mouse.up()
  await page.getByRole('combobox', { name: 'Matrix contexts' }).selectOption('all')
  await expect(matrix.getByRole('table')).toHaveCount(6)
  await expect(page).toHaveURL(/matrix=all/)
})

test('inherits the playground scope in a dialog and switches diff sources', async ({ page }) => {
  await page.goto('playground/fe.dialog/?theme=light&density=compact')
  await expect(page.locator('.ac-play-specimen').first()).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const trigger = page.locator('.ac-play-specimen').first().getByRole('button', { name: 'Review build' })
  await trigger.focus()
  await trigger.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Review build' })
  await expect(page.locator('.ac-Portal[data-theme="light"][data-density="compact"]')).toContainText('All checks passed')
  await dialog.press('Escape')
  await expect(trigger).toBeFocused()
  await page.goto('playground/fe.unified-diff-block/')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const preview = page.locator('.ac-play-specimen').first()
  await expect(preview.getByRole('region', { name: 'Published patch' })).toContainText('+Published')
  await page.getByRole('checkbox', { name: 'localPreview' }).check()
  await expect(preview.getByRole('region', { name: 'Local preview' })).toContainText('+Working copy')
})

test('exercises the token, keyboard and rail examples', async ({ page }) => {
  await page.goto('playground/fe.tokens/?token=sys.status.success.fg')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const sample = page.locator('.ac-play-specimen').first()
  // URL settings are applied by the playground's hydration effect.
  await expect(sample).toContainText('--ac-sys-status-success-fg')
  await page.getByRole('combobox', { name: 'token', exact: true }).selectOption('sys.surface.chrome')
  await expect(sample).toContainText('--ac-sys-surface-chrome')
  await page.goto('playground/fe.ime/')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const message = sample.getByRole('textbox')
  await message.fill('Candidate')
  await message.dispatchEvent('compositionstart')
  await message.press('Enter')
  await expect(sample.locator('output')).toBeEmpty()
  await message.dispatchEvent('compositionend')
  await message.fill('Confirmed')
  await message.press('Enter')
  await expect(sample.locator('output')).toHaveText('Confirmed')
  await page.goto('playground/fe.activity-rail/')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await page.getByRole('checkbox', { name: 'showLabels' }).uncheck()
  const rail = page.locator('.ac-play-specimen').first().getByRole('navigation')
  await rail.getByRole('button', { name: 'History' }).click()
  await expect(rail.getByRole('button', { name: 'History' })).toHaveAttribute('aria-current', 'page')
})

test('follows a token deep link, shows the release ratios, and respects reduced motion', async ({ page }) => {
  await page.goto('tokens/?token=comp.split.handle.size')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const selector = page.getByRole('combobox', { name: 'Token', exact: true })
  await expect(selector).toHaveValue('comp.split.handle.size')
  await expect(page.getByRole('table', { name: 'Resolved token values' })).toContainText('sys.space.hair')
  await page.getByLabel('Role family').selectOption('ink')
  await selector.selectOption('sys.ink.primary')
  const table = page.getByRole('table', { name: 'Resolved token values' })
  await expect(table.getByRole('row')).toHaveCount(7)
  await expect(page.getByText('text-ac-ink-primary', { exact: true })).toBeVisible()
  await expect(page.locator('.ac-token-consumers a').first()).toBeVisible()
  await expect(page.locator('.ac-token-pairs')).toContainText('19.061142529601344:1')
  await page.getByLabel('Contrast context').selectOption('light/compact')
  await page.getByRole('button', { name: 'Play motion' }).click()
  await expect(page.locator('.ac-token-track span').first()).toHaveCSS('transition-duration', '0.12s')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('.ac-token-track span').first()).toHaveCSS('transition-duration', '0s')
  await expect(page.getByText('0ms · reduced motion').first()).toBeVisible()
})

test('streams records, filters severity, selects files and isolates workbench preferences', async ({ page }) => {
  // Freeze time before hydration so a slow runner cannot append the fifth record before Pause.
  const start = new Date('2025-01-01T12:00:00Z')
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 60_000))
  await page.goto('showcase/build-log/')
  await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-measured', '')
  const logs = page.getByRole('list', { name: 'Log records' })
  await page.getByRole('button', { name: 'Pause stream' }).click()
  const resume = page.getByRole('button', { name: 'Resume stream' })
  await expect(resume).toBeVisible()
  await page.clock.runFor(4_000)
  await expect(logs.getByRole('listitem')).toHaveCount(4)
  await resume.click()
  await page.clock.resume()
  await expect(logs.getByRole('listitem')).toHaveCount(7)
  await page.getByLabel('Level').selectOption('warn')
  await expect(logs.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Filter log' }).fill('absent')
  await expect(page.getByText('No matching records')).toBeVisible()
  await page.getByRole('button', { name: 'build.config.json' }).click()
  const diff = page.locator('.ac-UnifiedDiffBlock')
  await expect(diff.locator('[data-kind="remove"]')).toContainText('"emitTrace": true')
  await expect(diff.locator('[data-kind="add"]')).toContainText('"emitTrace": false')
  await page.getByRole('button', { name: 'Failed', exact: true }).click()
  await expect(page.getByRole('table').getByRole('button')).toHaveCount(1)
  await expect(page.getByLabel('Unified diff')).toContainText('tests/counter.ts')
  await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('light')
  await page.getByRole('combobox', { name: 'Density', exact: true }).selectOption('compact')
  await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole('button', { name: 'Back to log' }).click()
  await page.getByRole('button', { name: 'Changed files' }).click()
  await expect(page.getByLabel('Unified diff')).toBeVisible()
})

test.describe('static export', () => {
  test.use({ javaScriptEnabled: false })
  test('exposes the index, sources, context values, records and diff before hydration', async ({ page }) => {
    await page.goto('/playground/')
    const links = page.locator('article a[href^="/v/' + release + '/playground/"]')
    await expect(links).toHaveCount(playgrounds.length)
    expect(await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))))
      .toEqual(playgrounds.map(path => '/v/' + release + '/' + path))
    for (const path of playgrounds) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByLabel('Live source')).toContainText('import')
      await expect(page.locator('article pre').last()).toContainText('import')
    }
    await page.goto('tokens/')
    await expect(page.getByRole('table', { name: 'Resolved token values' })).toContainText('light/compact')
    await page.goto('showcase/build-log/')
    await expect(page.getByRole('list', { name: 'Log records' })).toContainText('Compiled 18 modules')
    await expect(page.getByLabel('Unified diff')).toContainText('@@')
  })
})

const showcasePaths = ['playground/', ...playgrounds, 'tokens/', 'showcase/build-log/']
const batchSize = 12
for (const theme of ['dark', 'light']) test.describe('showcase accessibility in ' + theme, () => {
  for (let start = 0; start < showcasePaths.length; start += batchSize) {
    const paths = showcasePaths.slice(start, start + batchSize)
    test(`audits routes ${start + 1}–${start + paths.length} of ${showcasePaths.length}`, async ({ page }) => {
      test.setTimeout(180000)
      await page.addInitScript(value => localStorage.setItem('ac-docs:theme', value), theme)
      const failures = []
      for (const path of paths) {
        const isPlayground = playgrounds.includes(path)
        await page.goto(isPlayground ? path + '?theme=' + theme : path)
        if (path === 'showcase/build-log/') {
          await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-measured', '')
          await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption(theme)
        }
        if (isPlayground) await expect(page.locator('.ac-play-specimen').first()).toHaveAttribute('data-theme', theme)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        // Audit the selected palette after the native color transitions have finished.
        await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(resolve))
          await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished))
        })
        if (runAxe()) {
          const { violations } = await new AxeBuilder({ page }).analyze()
          for (const issue of violations) {
            failures.push([path, issue.id, issue.nodes.map(node => node.target)])
          }
        }
      }
      expect(failures).toEqual([])
    })
  }
})
