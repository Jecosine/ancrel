import { resolveReleaseVersion } from '../../../tooling/catalog/release.mjs'
import { expect, test, type Page } from '@playwright/test'
import { fullAxe, runAxe } from './axe-tier'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import type { ReleaseModel } from '@ancrel/catalog'
import { openPanel } from './panel'

const release = resolveReleaseVersion()
const { items, nav }: ReleaseModel = JSON.parse(readFileSync('../../.release/' + release + '/model.json', 'utf8'))
const components = items.filter(item => item.layer === 'frontend').map(item => item.id.slice(3))
const viewports = [{ width: 320, height: 900 }, { width: 390, height: 844 },
  { width: 1280, height: 800 }, { width: 1440, height: 900 }]

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))
  })
}

async function audit(page: Page, route: string, shouldRunAxe: boolean) {
  await settle(page)
  if (shouldRunAxe) {
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect.soft(violations.map(v => [v.id, v.nodes.map(node => node.target)]), route).toEqual([])
  }
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), route).toBe(0)
}

// Exercise keyboard modality before focusing each route's primary actions.
// Compare all four painted edges against the viewport and every clipping ancestor.
async function checkArticleFocus(page: Page, route: string) {
  await page.keyboard.press('Tab')
  const issues = await page.evaluate(() => {
    const errors: string[] = []
    const controls = document.querySelectorAll<HTMLElement>(
      '.ac-docs-copy button, .ac-docs-play-link, .ac-docs-catalog tbody tr:first-child a, ' +
      '.ac-play-fields > .ac-Field:first-child select, .ac-docs-home > ul > li:first-child a',
    )
    for (const control of controls) {
      control.focus({ preventScroll: true })
      control.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      const face = control.closest('.ac-SelectFrame') ?? control
      const style = getComputedStyle(face)
      const halo = style.boxShadow.match(/0px 0px 0px ([\d.]+)px/)
      const spread = Math.max(0, Number(halo?.[1] ?? 0), parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset))
      if (!control.matches(':focus-visible') || (!spread && style.boxShadow === 'none' && style.outlineStyle === 'none')) {
        errors.push('Missing focus on ' + control.outerHTML.slice(0, 100))
      }
      const bounds = face.getBoundingClientRect()
      const clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }
      for (let node = control.parentElement; node; node = node.parentElement) {
        const css = getComputedStyle(node)
        const rect = node.getBoundingClientRect()
        if (css.overflowX !== 'visible') {
          clip.left = Math.max(clip.left, rect.left + node.clientLeft)
          clip.right = Math.min(clip.right, rect.left + node.clientLeft + node.clientWidth)
        }
        if (css.overflowY !== 'visible') {
          clip.top = Math.max(clip.top, rect.top + node.clientTop)
          clip.bottom = Math.min(clip.bottom, rect.top + node.clientTop + node.clientHeight)
        }
      }
      const edges = [bounds.left - clip.left, bounds.top - clip.top, clip.right - bounds.right, clip.bottom - bounds.bottom]
      if (edges.some(space => space + 0.5 < spread)) errors.push([control.tagName, control.textContent, spread, edges].join(' '))
    }
    if (!controls.length) errors.push('No article action found')
    return errors
  })
  expect.soft(issues, route + ' keyboard focus').toEqual([])
}

for (const viewport of viewports) for (const theme of ['dark', 'light'] as const) {
  const { width } = viewport
  test.describe('responsive ' + width + ' ' + theme, () => {
    test.use({ viewport, colorScheme: theme, contextOptions: { reducedMotion: 'reduce' } })
    const pages = [...components.map(slug => 'docs/frontend/' + slug + '/'),
      ...nav.filter(p => p.slug.startsWith('start/')).map(p => 'docs/' + p.slug + '/'),
      './', 'docs/catalog/', 'playground/', ...components.map(slug => 'playground/fe.' + slug + '/')]
    const batchSize = 12
    for (let start = 0; start < pages.length; start += batchSize) test('fits and audits pages from ' + start, async ({ page }) => {
      test.setTimeout(180000)
      expect(components).toHaveLength(56)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      for (const slug of pages.slice(start, start + batchSize)) {
        const isComponent = slug.startsWith('docs/frontend/')
        await page.goto(slug.startsWith('playground/fe.') ? slug + '?theme=' + theme : slug)
        await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect(page.locator('h1')).toHaveCount(1)
        await audit(page, slug, fullAxe)
        await checkArticleFocus(page, slug)
        const issues = await page.evaluate(isComponent => {
          const problems: string[] = []
          const canvases = document.querySelectorAll<HTMLElement>('.ac-ShowcaseStage-canvas')
          if ((isComponent && !canvases.length) || document.documentElement.scrollWidth > innerWidth) problems.push('Page or canvas')
          for (const element of [document.querySelector('main')!, ...canvases,
            ...document.querySelectorAll<HTMLElement>('.ac-Stage-cell, .ac-Stage-cellBody, .ac-ShowcaseStage-toolbar')]) {
            element.scrollLeft = 10000
            if (element.scrollWidth > element.clientWidth || element.scrollLeft !== 0) {
              problems.push([element.closest<HTMLElement>('[data-stage]')?.dataset.stage, element.className,
                element.clientWidth, element.scrollWidth, element.scrollLeft].join(' '))
            }
            element.scrollLeft = 0
          }
          for (const toolbar of document.querySelectorAll('.ac-ShowcaseStage-toolbar')) {
            const centers = Array.from(toolbar.children, control => {
              const rect = control.getBoundingClientRect()
              return rect.y + rect.height / 2
            })
            if (Math.max(...centers) !== Math.min(...centers)) problems.push('Misaligned toolbar')
            if (innerWidth < 768) {
              for (const radio of toolbar.querySelectorAll('input[type="radio"]')) {
                const { width, height } = radio.getBoundingClientRect()
                // WCAG 2.5.8 minimum. Touch hit targets are covered by the coarse-pointer geometry specs.
                if (width < 24 || height < 24) problems.push('Small target ' + radio.outerHTML)
              }
            }
          }
          for (const step of document.querySelectorAll('[data-stage="fe.steps"] .ac-Step')) {
            const prose = step.querySelector('.ac-Step-prose')!.getBoundingClientRect()
            const aside = step.querySelector('.ac-Step-aside')!.getBoundingClientRect()
            if (innerWidth >= 1280 ? aside.x < prose.right || aside.y !== prose.y : aside.y < prose.bottom) {
              problems.push('Unexpected Steps columns')
            }
          }
          for (const gallery of document.querySelectorAll('.ac-Stage-gallery')) {
            const cells = Array.from(gallery.querySelectorAll<HTMLElement>(':scope > .ac-Stage-cell'))
            for (const [index, cell] of cells.entries()) {
              cell.scrollIntoView({ block: 'center', inline: 'nearest' })
              const rect = cell.getBoundingClientRect()
              const name = gallery.closest<HTMLElement>('[data-stage]')?.dataset.stage + ' cell ' + index
              if (!cell.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))) {
                problems.push(name + ' center')
              }
              for (const other of cells.slice(index + 1)) {
                const b = other.getBoundingClientRect()
                if (rect.left < b.right && rect.right > b.left && rect.top < b.bottom && rect.bottom > b.top) {
                  problems.push(name + ' overlap')
                }
              }
            }
          }
          return problems
        }, isComponent)
        expect.soft(issues, slug).toEqual([])
        if (!isComponent) continue
        // The emulated container must also collapse gallery columns on a wide desktop.
        await page.locator('.ac-ShowcaseSwitch input[value="mobile"]').evaluateAll(inputs =>
          inputs.forEach(input => (input as HTMLInputElement).click()))
        await settle(page)
        const mobileIssues = await page.locator('.ac-ShowcaseStage-frame[data-viewport="mobile"]').evaluateAll(stages =>
          stages.flatMap(stage => [stage, ...stage.querySelectorAll('.ac-Stage-cell, .ac-Stage-cellBody')]
            .filter(node => node.scrollWidth > node.clientWidth || (node === stage && node.clientWidth > 390))
            .map(node => [stage.getAttribute('data-stage'), node.className, node.clientWidth, node.scrollWidth])))
        expect.soft(mobileIssues, slug + ' mobile preview').toEqual([])
      }
      expect(errors).toEqual([])
    })

    test('keeps all four edges of the resize handle focus ring visible', async ({ page }) => {
      await page.goto('docs/frontend/resizable-split/')
      await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
      await expect(page.locator('[data-stage="fe.resizable-split"]')).toHaveAttribute('data-demo-ready', '')
      const split = page.locator('.ac-ShowcaseStage-canvas .ac-SplitExample')
      await split.getByRole('separator', { name: 'Resize notes' }).focus()
      await page.keyboard.press('Shift+Tab')
      const diff = split.locator('.ac-SplitExample-diff')
      await expect(diff).toBeFocused()
      await expect(diff).toBeInViewport({ ratio: 0.99 })
      await expect(diff).toHaveCSS('outline-style', 'solid')
      expect(await diff.evaluate(node => node.clientWidth)).toBeGreaterThan(100)
      const handles = page.locator('[data-stage="fe.resizable-split.handle"] .ac-ResizeHandle')
      await handles.nth(1).focus()
      await page.keyboard.press('Shift+Tab')
      const handle = handles.first()
      await expect(handle).toBeFocused()
      await handle.evaluate(node => node.scrollIntoView({ block: 'center' }))
      await settle(page)
      const shot = (await page.screenshot()).toString('base64')
      const result = await handle.evaluate(async (node, shot) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + shot
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        const rect = node.getBoundingClientRect()
        const x = Math.round(rect.x)
        const y = Math.round(rect.y)
        const w = Math.round(rect.width)
        const h = Math.round(rect.height)
        const pixels = [[x, y + h / 2], [x + w - 1, y + h / 2], [x + 5, y], [x + 5, y + h - 1]]
          .map(([left, top]) => Array.from(context.getImageData(left, top, 1, 1).data))
        context.fillStyle = getComputedStyle(node).getPropertyValue('--ac-sys-action-focus').trim()
        context.fillRect(0, 0, 1, 1)
        const focus = Array.from(context.getImageData(0, 0, 1, 1).data)
        return { pixels, focus, keyboard: node.matches(':focus-visible'),
          hit: node.contains(document.elementFromPoint(x + w / 2, y + h / 2)) }
      }, shot)
      expect(result.keyboard && result.hit).toBeTruthy()
      expect(result.pixels).toEqual(Array(4).fill(result.focus))
    })

    test('audits changed pages and expanded examples without severity filters', async ({ page }) => {
      test.setTimeout(240000)
      const routes = ['bottom-sheet', 'chip-bar', 'drawer', 'filter-bar', 'unified-diff-block', 'chat-composer', 'workspace-shell']
      for (const slug of routes) {
        await page.goto('docs/frontend/' + slug + '/')
        await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
        await expect(page.locator('[data-stage="fe.' + slug + '"]')).toHaveAttribute('data-demo-ready', '')
        await audit(page, slug, fullAxe)
        const demo = page.locator('[data-stage="fe.' + slug + '"] .ac-ShowcaseStage-canvas')
        if (slug === 'workspace-shell') {
          for (const layout of ['workbench', 'studio', 'editorial']) {
            const stage = page.locator('[data-stage="fe.workspace-shell.' + layout + '"]')
            await stage.getByRole('radio', { name: 'Mobile' }).check()
            const review = await openPanel(page, 'Review', stage)
            await audit(page, layout + ' review', runAxe(width))
            await review.close('Escape')
          }
          if (width < 768) {
            const contents = await openPanel(page, 'Contents')
            await audit(page, 'Contents', runAxe(width))
            await expect(contents.dialog.getByRole('navigation', { name: 'Page tree' })).toBeVisible()
            await contents.close('Back to page')
            const metadata = await openPanel(page, 'Package details')
            await expect(metadata.dialog.locator('[data-ac="MetadataStrip"]')).toContainText('@ancrel/workspace')
            await audit(page, 'Package details', runAxe(width))
            await metadata.close('Escape')
            const { dialog: sheet } = await openPanel(page, 'Details')
            await audit(page, 'Details', runAxe(width))
            const dock = page.locator('.ac-docs-shell > .ac-WorkspaceShell-dock')
            const bottom = await sheet.evaluate(node => node.getBoundingClientRect().bottom)
            expect(bottom).toBeLessThanOrEqual(await dock.evaluate(node => node.getBoundingClientRect().top))
            expect(await sheet.locator('.ac-ModalBody').evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThan(bottom)
          }
        } else if (slug === 'filter-bar') {
          const stage = page.locator('[data-stage="fe.filter-bar.composed"]')
          await stage.getByRole('radio', { name: 'Mobile' }).check()
          await stage.getByRole('button', { name: /Filters \(/ }).click()
        } else if (slug === 'chat-composer') {
          await page.locator('[data-stage="fe.chat-composer.review"]').getByRole('button', { name: 'Review #4821' }).click()
        } else if (slug === 'unified-diff-block') {
          const stage = page.locator('[data-stage="fe.unified-diff-block-hunks"]')
          await stage.getByRole('radio', { name: 'Mobile' }).check()
          const file = stage.getByRole('region', { name: 'Review by file' }).getByRole('button').first()
          await file.click()
          await expect(file).toHaveAttribute('aria-expanded', 'false')
        } else {
          await demo.getByRole('button').first().click()
        }
        await audit(page, slug + ' expanded', runAxe(width))
      }
    })

    test('retains build log and studio drafts under the inspector', async ({ page }) => {
      test.setTimeout(90000)
      for (const task of ['showcase/build-log/', 'playground/fe.chat-composer/']) {
        const log = task.startsWith('showcase')
        await page.goto(task + '?theme=' + theme)
        if (log) {
          await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-measured', '')
          await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption(theme)
        } else await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
        const main = await page.locator('main').elementHandle()
        const input = log ? page.getByRole('searchbox') : page.locator('.ac-play-specimen textarea').first()
        const value = log ? 'compiled' : 'Review build #4821 before merging.'
        await input.fill(value)
        await audit(page, task, runAxe(width))
        if (!log) {
          const specimen = page.locator('.ac-play-specimen').first()
          await expect(specimen.getByRole('button', { name: 'Approve change' })).toBeInViewport({ ratio: 1 })
          expect(await specimen.locator('.ac-ChipBar-track').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
        }
        if (width < 768) {
          const name = log ? 'Changed files' : 'Details'
          await page.getByRole('button', { name, exact: true }).click()
          if (log) await expect(page.getByLabel('Unified diff')).toBeVisible()
          else await expect(page.getByRole('dialog').getByRole('link', { name: 'Live source' })).toBeVisible()
        } else if (log) await page.locator('.ac-build-tree button').last().click()
        else await page.locator('.ac-play-specimen').first().getByRole('button', { name: 'Review #4821' }).click()
        await audit(page, task + ' expanded', runAxe(width))
        expect(await main!.evaluate(node => node.isConnected)).toBeTruthy()
        await expect(input).toHaveValue(value)
      }
    })
  })
}

for (const density of ['compact', 'comfortable']) for (const theme of ['light', 'dark'] as const) {
  test('preserves narrow navigation and draft at the breakpoint in ' + theme + ' ' + density, async ({ page }) => {
    await page.addInitScript(({ theme, density }) => {
      localStorage.setItem('ac-docs:theme', theme)
      localStorage.setItem('ac-docs:density', density)
    }, { theme, density })
    await page.setViewportSize({ width: 769, height: 812 })
    await page.goto('docs/frontend/chat-composer/')
    await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
    await expect(page.locator('[data-stage="fe.chat-composer"]')).toHaveAttribute('data-demo-ready', '')
    await expect(page.locator('.ac-docs-brand')).toHaveCSS('text-decoration-line', 'none')
    await expect(page.getByRole('combobox', { name: 'Review model' })).toHaveAttribute('data-size', 'sm')
    const main = await page.locator('main').elementHandle()
    const input = page.locator('[data-stage="fe.chat-composer"] textarea')
    await input.fill('Unsent at the breakpoint')
    for (const width of [768, 767, 390, 768, 769]) {
      await page.setViewportSize({ width, height: 812 })
      const contents = page.getByRole('button', { name: 'Contents', exact: true })
      await expect(contents).toHaveCount(width < 768 ? 1 : 0)
      await expect(input).toHaveValue('Unsent at the breakpoint')
      expect(await main!.evaluate(node => node.isConnected && node === document.querySelector('main'))).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      if (width < 768) {
        // A narrow window with a mouse keeps the desktop control scale. Touch sizing needs a coarse pointer.
        await expect(input).toHaveCSS('font-size', density === 'compact' ? '12px' : '13px')
        expect((await contents.boundingBox())!.height).toBeGreaterThanOrEqual(24)
      }
    }
  })
}

for (const [layout, path] of [
  ['editorial', 'docs/frontend/workspace-shell/'],
  ['editorial', 'playground/fe.chat-composer/'],
  ['workbench', 'showcase/build-log/'],
]) {
  test('retains reading position across both breakpoint round trips in ' + layout + ' ' + path, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(path)
    const shell = page.locator(layout === 'workbench' ? '.ac-build-shell' : '.ac-docs-shell')
    await expect(shell).toHaveAttribute('data-layout', layout)
    await expect(shell).toHaveAttribute('data-measured', '')
    await expect(shell).toHaveAttribute('data-narrow', '')
    if (path === 'docs/frontend/workspace-shell/') {
      const demo = page.locator('main [data-stage="fe.workspace-shell"] [data-ac="WorkspaceShell"]')
      await expect(demo).toHaveAttribute('data-measured', '')
    }
    if (layout === 'workbench') {
      // At normal type sizes the whole log fits on desktop.
      await page.addStyleTag({ content: 'html { font-size: 32px !important }' })
      await page.getByRole('searchbox', { name: 'Filter log' }).fill('e')
    }
    const offset = layout === 'workbench' ? 60 : 160
    const main = await page.locator('main').elementHandle()
    await settle(page)
    await main!.evaluate((node, top) => { node.scrollTop = top }, offset)
    for (const width of [1280, 390, 1280]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
      if (width < (layout === 'workbench' ? 920 : 768)) await expect(shell).toHaveAttribute('data-narrow', '')
      else await expect(shell).not.toHaveAttribute('data-narrow')
      await settle(page)
      expect(await main!.evaluate(node => [node === document.querySelector('main'), node.scrollTop])).toEqual([true, offset])
    }
    if (path !== 'docs/frontend/workspace-shell/') return
    // The embedded studio is normally capped by the article width and has
    // only a one-line summary. Give it a real breakpoint and scroll range.
    const studio = page.locator('[data-layout="studio"]')
    await page.addStyleTag({ content: `
      [data-layout="studio"] { inline-size: 100vw }
      [data-layout="studio"] [data-pane="main"] p { min-block-size: 100vh }
    ` })
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(studio).toHaveAttribute('data-narrow', '')
    const summary = await studio.locator('[data-pane="main"]').elementHandle()
    await summary!.evaluate((node, top) => { node.scrollTop = top }, offset)
    for (const width of [1280, 390, 1280]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 800 })
      if (width === 390) await expect(studio).toHaveAttribute('data-narrow', '')
      else await expect(studio).not.toHaveAttribute('data-narrow')
      await settle(page)
      expect(await summary!.evaluate(node => [node.isConnected, node.scrollTop])).toEqual([true, offset])
    }
  })
}

test('paints all four focus ring edges on both SplitButton triggers, the docked composer and toolbar buttons', async ({ page, browserName }) => {
  test.setTimeout(180000)
  for (const viewport of viewports) for (const theme of ['dark', 'light'] as const) {
    await test.step(`${viewport.width}px ${theme}`, async () => {
      await page.setViewportSize(viewport)
      await checkFocusRings(page, browserName, theme)
    })
  }
})

async function checkFocusRings(page: Page, browserName: string, theme: 'dark' | 'light') {
  for (const [slug, selector, control] of [
    ['split-button', '.ac-docs-copy .ac-SplitButton > button', ''],
    ['split-button', '.ac-docs-copy .ac-SplitButton-trigger', ''],
    ['workspace-shell', '[data-stage="fe.workspace-shell.studio"] .ac-ChatComposer', 'textarea'],
    ['icon-button', '[data-stage="fe.icon-button"] [aria-label="Pin note"]', ''],
    ['button', '[data-stage="fe.button"] .ac-ButtonGroup > button:first-child', ''],
  ]) {
    await page.emulateMedia({ colorScheme: theme, forcedColors: 'none', reducedMotion: 'reduce' })
    await page.goto('docs/frontend/' + slug + '/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.locator('.ac-docs-shell')).toHaveAttribute('data-measured', '')
    // Let the shell finish restoring scroll offsets after its first measurement.
    await settle(page)
    const ring = page.locator(selector)
    const target = control ? ring.locator(control) : ring
    async function focusAndCenter() {
      await page.keyboard.press('Tab')
      await target.evaluate(node => (node as HTMLElement).focus({ preventScroll: true }))
      await ring.evaluate(node => node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }))
      await settle(page)
    }
    for (const forcedColors of ['none', 'active'] as const) {
      if (forcedColors === 'active' && browserName !== 'chromium') continue
      await page.emulateMedia({ colorScheme: theme, forcedColors, reducedMotion: 'reduce' })
      await focusAndCenter()
      if (!await target.evaluate(node => node.matches(':focus-visible'))) await focusAndCenter()
      await expect(target).toBeFocused()
      expect(await target.evaluate(node => node.matches(':focus-visible'))).toBe(true)
      await expect(ring).toBeInViewport({ ratio: 0.99 })
      const withRing = await page.screenshot()
      // Keep focus and the control border unchanged. Compare only the three
      // pixels outside each edge, where a sibling or scroll clip can hide it.
      const without = await page.screenshot({ style: selector + ' { box-shadow: none !important; outline: none !important }' })
      const edges = await ring.evaluate(async (node, shots) => {
        const rect = node.getBoundingClientRect()
        const pixels = await Promise.all(shots.map(async shot => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + shot
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = image.width
          canvas.height = image.height
          const context = canvas.getContext('2d')!
          context.drawImage(image, 0, 0)
          const x = Math.round(rect.left + rect.width / 2)
          const y = Math.round(rect.top + rect.height / 2)
          return [
            context.getImageData(Math.round(rect.left) - 3, y - 4, 3, 8).data,
            context.getImageData(Math.round(rect.right), y - 4, 3, 8).data,
            context.getImageData(x - 4, Math.round(rect.top) - 3, 8, 3).data,
            context.getImageData(x - 4, Math.round(rect.bottom), 8, 3).data,
          ]
        }))
        return pixels[0].map((edge, i) => edge.some((v, j) => j % 4 !== 3 && Math.abs(v - pixels[1][i][j]) >= 3))
      }, [withRing, without].map(shot => shot.toString('base64')))
      expect(edges, selector + ' forced colors ' + forcedColors).toEqual([true, true, true, true])
    }
  }
}

for (const width of [330, 1280]) for (const theme of ['dark', 'light'] as const) {
  test.describe('workbench keyboard and accessibility ' + width + ' ' + theme, () => {
    test.use({ viewport: { width, height: 900 }, colorScheme: theme })
    for (const density of ['compact', 'comfortable']) test(density, async ({ page }) => {
      test.setTimeout(90000)
      for (const slug of ['work-dispatch-tree', 'collapsible-split', 'scope-policy-matrix']) {
        if (density === 'compact') {
          const docs = 'docs/frontend/' + slug + '/'
          await page.goto(docs)
          await expect(page.locator('.ac-docs-example[data-stage]')).toHaveAttribute('data-demo-ready', '')
          await audit(page, docs, runAxe())
        }
        const route = 'playground/fe.' + slug + '/?theme=' + theme + '&density=' + density
        await page.goto(route)
        await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
        const preview = page.locator('[data-example="fe.' + slug + '"]').first()
        await expect(preview).toHaveAttribute('data-theme', theme)
        await expect(preview).toHaveAttribute('data-density', density)
        await audit(page, route, runAxe())
        if (slug === 'work-dispatch-tree') {
          const tree = preview.getByRole('tree', { name: 'Dispatch preview' })
          const task = tree.getByRole('treeitem', { name: /Plan release notes/ })
          await task.press('ArrowLeft')
          await expect(task).toHaveAttribute('aria-expanded', 'false')
          await task.press('ArrowRight')
          await expect(task).toHaveAttribute('aria-expanded', 'true')
          await task.press('ArrowDown')
          await expect(tree.getByRole('treeitem', { name: /Publish snapshot/ })).toBeFocused()
        } else if (slug === 'collapsible-split') {
          const separator = preview.getByRole('separator', { name: 'Resize sample panes' })
          await separator.press('Home')
          await expect(separator).toHaveAttribute('aria-valuenow', (await separator.getAttribute('aria-valuemin'))!)
          const toggle = preview.getByRole('button', { name: 'Outline' })
          await toggle.press('Enter')
          await expect(toggle).toHaveAttribute('aria-expanded', 'false')
          await expect(separator).toBeHidden()
          await toggle.press('Space')
          await expect(separator).toBeVisible()
        } else {
          const name = /Local host.*Atlas console.*Build triage/
          const subscribe = preview.getByRole('checkbox', { name })
          await expect(subscribe).toBeChecked()
          await subscribe.press('Space')
          await expect(subscribe).not.toBeChecked()
          await expect(preview.getByRole('combobox', { name })).toBeDisabled()
        }
      }
    })
  })
}
