import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'

async function visit(page: Page, slug: string) {
  await page.goto('docs/frontend/' + slug + '/')
  const demo = page.locator('[data-stage="fe.' + slug + '"]')
  await expect(demo).toHaveAttribute('data-demo-ready', '')
  await demo.scrollIntoViewIfNeeded()
  return demo
}
async function audit(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect
    .soft(
      violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
      label,
    )
    .toEqual([])
  expect
    .soft(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      label,
    )
    .toBe(0)
}
const slugs = [
  'model-picker',
  'provider-connection-tester',
  'provider-config-form',
  'provider-manager',
  'model-role-matrix',
]
for (const width of [320, 390, 1280, 1440])
  for (const theme of ['light', 'dark']) {
    test.describe('provider controls ' + width + ' ' + theme, () => {
      test.use({ viewport: { width, height: width < 768 ? 844 : 800 }, deviceScaleFactor: 2 })
      test('audits default and open controls', async ({ page, browserName }) => {
        test.setTimeout(150000)
        await page.addInitScript((theme) => localStorage.setItem('ac-docs:theme', theme), theme)
        for (const slug of slugs) {
          const demo = await visit(page, slug)
          const snapshot = async (state: string) => {
            await audit(page, slug + ' ' + state)
            const directory = process.env.ANCREL_SHOTS
            if (directory && browserName === 'chromium' && [390, 1280].includes(width)) {
              await page.screenshot({
                animations: 'disabled',
                path: join(directory, [slug, width, theme, state].join('-') + '.png'),
              })
            }
          }
          await snapshot('default')
          if (slug === 'model-picker' || slug === 'model-role-matrix') {
            await demo
              .getByRole('button', { name: slug === 'model-picker' ? /^Model ·/ : /Writer parameters/ })
              .click()
            await expect(page.getByRole('dialog')).toHaveCount(1)
          } else if (slug === 'provider-manager') {
            await demo.getByRole('checkbox', { name: 'Enable Cloud' }).click()
            await expect(page.getByRole('dialog')).toContainText('writer')
          } else {
            await demo.getByLabel('Example', { exact: true }).selectOption('401')
            const sentinel = 'SENTINEL-KEY-1932'
            if (slug === 'provider-config-form') {
              await demo.getByRole('button', { name: 'Replace' }).click()
              await demo.getByLabel('New key').fill(sentinel)
            }
            await demo.getByRole('button', { name: 'Test connection' }).click()
            await expect(demo.getByRole('alert')).toContainText('401')
            expect(await page.content()).not.toContain(sentinel)
            expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
              sentinel,
            )
          }
          await snapshot('active')
          await page.keyboard.press('Escape')
        }
      })
    })
  }
test('keeps a single chooser, keyboard focus and composed query across breakpoints', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 844 })
  const demo = await visit(page, 'model-picker')
  const trigger = demo.getByRole('button', { name: /^Model ·/ })
  await trigger.press('Enter')
  const search = page.getByLabel('Search models')
  await search.fill('swi')
  await search.press('ArrowDown')
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  for (const width of [767, 768, 767]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.locator('[data-ac="Popover"],[data-ac="BottomSheet"]')).toHaveCount(1)
    await expect(page.locator(width === 767 ? '[data-ac="BottomSheet"]' : '[data-ac="Popover"]')).toBeVisible()
    await expect(search).toHaveValue('swi')
  }
  await search.press('Enter')
  await expect(trigger).toContainText('Swift')
  await expect(trigger).toBeFocused()
})
