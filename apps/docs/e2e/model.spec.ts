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
          if (slug === 'provider-config-form' && width < 768) {
            const methods = demo.locator('.ac-ModelMethod')
            await expect(methods).toHaveText(['GET', 'POST'])
            expect(
              await methods.evaluateAll((nodes) =>
                nodes.every((el) => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight))),
              ),
            ).toBe(true)
          }
          await snapshot('default')
          if (slug === 'model-picker' || slug === 'model-role-matrix') {
            await demo
              .getByRole('button', { name: slug === 'model-picker' ? /^Model ·/ : /Writer parameters/ })
              .click()
            await expect(page.getByRole('dialog')).toHaveCount(1)
          } else if (slug === 'provider-manager') {
            await demo.getByRole('checkbox', { name: 'Enable Cloud' }).click()
            await expect(page.getByRole('dialog')).toContainText('Writer')
          } else {
            await demo.getByRole('button', { name: '401', exact: true }).click()
            const sentinel = 'SENTINEL-KEY-1932'
            if (slug === 'provider-config-form') {
              await demo.getByRole('button', { name: 'Replace' }).click()
              await demo.getByLabel('New key').fill(sentinel)
            }
            await demo.getByRole('button', { name: 'Test connection' }).click()
            await expect(demo.getByRole('alert')).toContainText('401')
            await demo.getByRole('alert').evaluate((el) => el.scrollIntoView({ block: 'center' }))
            expect(await page.content()).not.toContain(sentinel)
            expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(
              sentinel,
            )
          }
          await snapshot('active')
          if (slug === 'model-picker') {
            const search = page.getByLabel('Search models')
            await search.focus()
            await expect(page.locator('.ac-ModelSearch .ac-TextInputFrame')).toHaveCSS('box-shadow', 'none')
            await expect(search).toHaveCSS('outline-style', 'none')
            const row = page.locator('.ac-ModelRow').filter({ hasText: 'Vision' })
            await expect(row.getByRole('button')).toHaveCount(2)
            const actions = await row.getByRole('button').all()
            for (const action of actions) {
              await action.hover()
              await expect(row).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
              for (const button of actions) {
                await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
              }
            }
          }
          await page.keyboard.press('Escape')
        }
      })
    })
  }
test.describe('touch parameter actions', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  for (const theme of ['light', 'dark']) {
    test('keeps Reset clear of adjacent inputs in ' + theme, async ({ page }) => {
      await page.addInitScript(value => localStorage.setItem('ac-docs:theme', value), theme)
      const demo = await visit(page, 'model-role-matrix')
      await demo.getByRole('button', { name: /Writer parameters/ }).tap()
      const reset = page.getByRole('button', { name: 'Reset temperature' })
      await expect(reset).toBeVisible()
      const box = (await reset.boundingBox())!
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      const gaps = await page.locator('.ac-ModelParams .ac-Field').evaluateAll(fields => fields.map(field => {
        const label = field.querySelector('label')!.getBoundingClientRect()
        const control = field.querySelector('.ac-TextInputFrame, .ac-SelectFrame')!.getBoundingClientRect()
        return { gap: control.top - label.bottom, top: control.top, bottom: control.bottom }
      }))
      expect(new Set(gaps.map(field => Math.round(field.gap))).size).toBe(1)
      for (const control of gaps) {
        expect(control.bottom <= box.y || control.top >= box.y + box.height).toBe(true)
      }
      await audit(page, 'touch parameters ' + theme)
      await reset.tap()
      await expect(reset).toHaveCount(0)
    })
  }
})

test('keeps a single chooser, keyboard focus and composed query across breakpoints', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 844 })
  const demo = await visit(page, 'model-picker')
  const trigger = demo.getByRole('button', { name: /^Model ·/ })
  await trigger.press('Enter')
  const search = page.getByLabel('Search models')
  await search.fill('swi')
  await page.keyboard.press('ArrowDown')
  await search.dispatchEvent('compositionstart')
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  for (const width of [767, 768, 767]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(page.locator('[data-ac="Popover"],[data-ac="BottomSheet"]')).toHaveCount(1)
    await expect(page.locator(width === 767 ? '[data-ac="BottomSheet"]' : '[data-ac="Popover"]')).toBeVisible()
    await expect(search).toHaveValue('swi')
    await expect(search).toBeFocused()
  }
  await page.keyboard.press('Enter')
  await expect(trigger).toContainText('Swift')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  const sheet = page.locator('[data-ac="BottomSheet"]')
  await expect(sheet).toHaveAttribute('data-detent', 'half')
  await search.focus()
  await expect(sheet).toHaveAttribute('data-detent', 'full')
  await page.getByRole('button', { name: 'Resize sheet' }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(sheet).toHaveAttribute('data-detent', 'half')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('rejects pasted URL credentials without exposing them', async ({ page }) => {
  const log: string[] = []
  page.on('console', (message) => log.push(message.text()))
  page.on('pageerror', (error) => log.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          sessionStorage.setItem('clipboard', value)
        },
      },
    })
  })
  const demo = await visit(page, 'provider-config-form')
  const url = demo.getByLabel('Base URL')
  const unsafe = 'https://sentinel_url_user:sentinel_url_pass@gateway.example/v1?api_key=sentinel_q#sentinel_f'
  for (const paste of [true, false]) {
    if (paste) {
      expect(
        await url.evaluate((node, text) => {
          const clipboardData = new DataTransfer()
          clipboardData.setData('text/plain', text)
          return node.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
          )
        }, unsafe),
      ).toBe(false)
    } else await url.fill(unsafe)
    await expect(url).toHaveValue('')
    await expect(demo.getByText(/Remove credentials/)).toBeVisible()
    for (const name of ['Test connection', 'Save provider'])
      await expect(demo.getByRole('button', { name })).toBeDisabled()
    expect(await page.content()).not.toContain('sentinel_')
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('sentinel_')
    expect(log.join(' ')).not.toContain('sentinel_')
    await url.fill('https://gateway.example/team/v1')
  }
  await expect(demo.getByRole('button', { name: 'Test connection' })).toBeEnabled()
})
