import { test, expect, type Page, type Locator } from '@playwright/test'

async function visit(page: Page, slug: string) {
  await page.goto('docs/frontend/' + slug + '/')
  const demo = page.locator('[data-stage="fe.' + slug + '"]')
  await expect(demo).toHaveAttribute('data-demo-ready', '')
  await demo.scrollIntoViewIfNeeded()
  return demo
}
const height = async (node: Locator) => Math.round((await node.boundingBox())!.height * 100) / 100
async function density(page: Page, value: 'comfortable' | 'compact') {
  await page.evaluate(next => {
    document.documentElement.dataset.density = next
    for (const el of document.querySelectorAll('[data-density]')) {
      if (el.getAttribute('data-density') !== 'touch') el.setAttribute('data-density', next)
    }
  }, value)
}

test.describe('desktop fine-pointer geometry', () => {
  test.use({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
  for (const [mode, control, chip] of [['comfortable', 32, 24], ['compact', 28, 22]] as const) {
    test('controls share one ' + control + 'px height and chips measure ' + chip + 'px in ' + mode, async ({ page }) => {
      test.setTimeout(90000)
      const field = await visit(page, 'field')
      await density(page, mode)
      const fieldHeight = await height(field.locator('.ac-TextInputFrame').first())
      const form = await visit(page, 'provider-config-form')
      await density(page, mode)
      const name = await height(form.getByLabel('Name').locator('xpath=ancestor::span[contains(@class,"ac-TextInputFrame")]'))
      const protocol = await height(form.getByLabel('Protocol'))
      const matrix = await visit(page, 'model-role-matrix')
      await density(page, mode)
      const atlas = matrix.getByRole('button', { name: /Writer model/ })
      const atlasHeight = await height(atlas)
      expect({ fieldHeight, name, protocol, atlasHeight }).toEqual({
        fieldHeight: control, name: control, protocol: control, atlasHeight: control,
      })
      await atlas.click()
      const popover = page.locator('[data-ac="Popover"]')
      await expect(popover).toBeVisible()
      const chips = popover.locator('.ac-ChipBar-items > .ac-Button')
      const sizes = await chips.evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect()
        return [Math.round(box.height * 100) / 100, Math.round(box.top)]
      }))
      expect(sizes.length).toBeGreaterThan(3)
      expect(sizes.map(s => s[0])).toEqual(sizes.map(() => chip))
      expect(new Set(sizes.map(s => s[1])).size).toBe(1)
      const overflow = await popover.evaluate(node => node.scrollHeight - node.clientHeight)
      expect(overflow).toBeLessThanOrEqual(1)
      const [panel, trigger] = [await popover.boundingBox(), await atlas.boundingBox()]
      const gap = panel!.y >= trigger!.y ? panel!.y - (trigger!.y + trigger!.height) : trigger!.y - (panel!.y + panel!.height)
      expect(gap).toBeGreaterThanOrEqual(4)
      expect(Math.round(panel!.width)).toBe(372)
      const rows = await popover.locator('.ac-ModelRow').evaluateAll(nodes => nodes.map(n => Math.round(n.getBoundingClientRect().height)))
      expect(rows.length).toBeGreaterThan(0)
      expect(rows.every(h => h === 38)).toBe(true)
    })
  }
  test('the picker popover opens below its trigger when there is room', async ({ page }) => {
    const demo = await visit(page, 'model-picker')
    const trigger = demo.getByRole('button', { name: /^Model ·/ })
    await trigger.evaluate(node => node.scrollIntoView({ block: 'start' }))
    await page.evaluate(() => window.scrollBy(0, -200))
    await trigger.click()
    const panel = (await page.locator('[data-ac="Popover"]').boundingBox())!
    const box = (await trigger.boundingBox())!
    expect(panel.y).toBeGreaterThanOrEqual(box.y + box.height)
  })
})

test('RegionOverlay stays passive and distinguishable after image hydration and reflow', async ({ page }) => {
  const demo = await visit(page, 'region-overlay')
  const grayscale = page.locator('[data-stage="fe.region-overlay.grayscale"]')
  await expect(grayscale.locator('figure')).toHaveCSS('filter', 'grayscale(1)')
  await expect(grayscale.locator('[data-mark="callout"]')).toHaveText(['1', '2'])
  const layer = demo.locator('.ac-RegionExampleLayer [data-ac="RegionOverlay"]')
  await expect(layer).toHaveCount(3)
  expect(await page.locator('[data-ac="RegionOverlay"] clipPath').evaluateAll(paths =>
    new Set(paths.map(path => path.id)).size === paths.length)).toBe(true)

  for (const [width, mode, theme] of [[1280, 'comfortable', 'light'], [390, 'compact', 'dark']] as const) {
    await page.setViewportSize({ width, height: 844 })
    await density(page, mode)
    await demo.locator('figure').evaluate((node, theme) => node.setAttribute('data-theme', theme), theme)
    for (const forcedColors of ['none', 'active'] as const) {
      await page.emulateMedia({ forcedColors })
      await expect(layer.first()).toHaveCSS('pointer-events', 'none')
      await expect(demo.locator('[data-mark="callout"]')).toHaveText(['1', '2'])
      const patterns = await demo.locator('.ac-RegionExampleLegend [data-mark]').evaluateAll(nodes =>
        nodes.map(node => getComputedStyle(node).strokeDasharray))
      expect(patterns[0]).toBe('none')
      expect(new Set(patterns).size).toBe(5)
      const drawn = await demo.locator('.ac-RegionExampleLayer [data-mark="bbox"], .ac-RegionExampleLayer [data-mark="pair-link"]')
        .evaluateAll(nodes => nodes.map(node => getComputedStyle(node).strokeDasharray))
      expect(drawn).toEqual([patterns[4], patterns[0], patterns[1]])
      await expect.poll(() => demo.evaluate(node => {
        const images = node.querySelectorAll('img')
        return Array.from(node.querySelectorAll('.ac-RegionExampleLayer [data-mark="bbox"] > rect'), (box, i) => {
          const rect = box.getBoundingClientRect()
          const image = images[i].getBoundingClientRect()
          const dx = rect.x + rect.width / 2 - (image.x + image.width * (i ? 0.43 : 0.57))
          const dy = rect.y + rect.height / 2 - (image.y + image.height * (i ? 0.42 : 0.58))
          return Math.hypot(dx, dy) < 1
        })
      })).toEqual([true, true])
    }
  }
})

test.describe('touch sizing', () => {
  test.describe('coarse pointer', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
    test('expands controls to the 44px hit target', async ({ page }) => {
      const form = await visit(page, 'provider-config-form')
      expect(await height(form.getByLabel('Protocol'))).toBeGreaterThanOrEqual(44)
      expect(await height(form.getByRole('button', { name: 'Save provider' }))).toBeGreaterThanOrEqual(44)
      const name = form.getByLabel('Name').locator('xpath=ancestor::span[contains(@class,"ac-TextInputFrame")]')
      expect(await height(name)).toBe(await height(form.getByLabel('Protocol')))
    })
  })
  test.describe('narrow window with a mouse', () => {
    test.use({ viewport: { width: 390, height: 844 } })
    test('keeps the desktop control scale', async ({ page }) => {
      const form = await visit(page, 'provider-config-form')
      expect(await height(form.getByLabel('Protocol'))).toBe(32)
    })
  })
  test.describe('mobile stage preview', () => {
    test.use({ viewport: { width: 1280, height: 800 } })
    test('applies touch sizing inside the 390px frame only', async ({ page }) => {
      await page.goto('docs/frontend/filter-bar/')
      const stage = page.locator('[data-stage="fe.filter-bar.composed"]')
      await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
      const desktop = await height(stage.getByRole('searchbox').locator('xpath=ancestor::span[contains(@class,"ac-TextInputFrame")]'))
      expect(desktop).toBe(32)
      await stage.getByRole('radio', { name: 'Mobile' }).check()
      const mobile = await height(stage.getByRole('searchbox').locator('xpath=ancestor::span[contains(@class,"ac-TextInputFrame")]'))
      expect(mobile).toBeGreaterThanOrEqual(44)
    })
  })
})
