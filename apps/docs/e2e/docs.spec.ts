import { resolveReleaseVersion } from '../../../tooling/catalog/release.mjs'
import { test, expect } from '@playwright/test'
import type { ReleaseModel } from '@ancrel/catalog'
import { openSearchIndex } from '../lib/search.mjs'
import { runAxe } from './axe-tier'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { openPanel } from './panel'

const reference = 'docs/frontend/resizable-split/'
const release = resolveReleaseVersion()
const { nav, items }: ReleaseModel = JSON.parse(readFileSync('../../.release/' + release + '/model.json', 'utf8'))
const quickStart = 'docs/start/vite-tailwind-v3/'

test('groups release pages by concept and package while retaining their published URLs', async ({ page }) => {
  await page.goto('docs/guides/rsi-architecture/')
  const tree = page.getByRole('navigation', { name: 'Page tree' })
  const top = tree.locator(':scope > ul > li > details')
  await expect(top.locator(':scope > summary')).toHaveText(['Start & Concepts', 'Frontend', 'Backend', 'Guides', 'Recipes', 'Archive'])
  await expect(tree.locator(':scope > ul > li > a')).toHaveText(['Overview', 'Catalog'])
  await expect(top.locator(':scope[open] > summary')).toHaveText(['Start & Concepts', 'Frontend', 'Backend'])
  const prefix = '/v/' + release + '/'
  const concepts = top.nth(0)
  const promoted = nav.filter(p => p.slug.startsWith('start/') || ['guides/rsi-architecture', 'guides/architecture', 'guides/cli'].includes(p.slug))
  await expect(concepts.locator('a')).toHaveCount(promoted.length)
  for (const page of promoted) await expect(concepts.locator('a[href="' + prefix + 'docs/' + page.slug + '/"]')).toHaveCount(1)
  await expect(tree.locator('a[aria-current="page"]')).toHaveText('RSI 自改进引擎如何工作')
  await expect(page.locator('head link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', prefix + 'raw/guides/rsi-architecture.md')
  await expect(page.locator('main article')).toContainText('当前已支持（Ancrel ' + release)
  await expect(top.nth(1).locator('details > summary')).toHaveText(['Tokens', 'UI', 'Workspace', 'Client Core', 'Flow', 'Math'])
  await expect(top.nth(2).locator('details > summary')).toHaveText(['Runtime', 'RSI Engine & Templates'])
  const packages: Record<string, string> = { '@ancrel/tokens': 'Tokens', '@ancrel/ui': 'UI', '@ancrel/workspace': 'Workspace', '@ancrel/client-core': 'Client Core', '@ancrel/flow': 'Flow', '@ancrel/math': 'Math' }
  for (const item of items) {
    const name = item.layer === 'frontend' ? packages[item.package.name] : item.id === 'be.task-runtime' ? 'Runtime' : 'RSI Engine & Templates'
    const section = tree.locator('details').filter({ has: page.locator('summary', { hasText: new RegExp('^' + name + '$') }) }).last()
    await expect(section.locator('a[href="' + prefix + 'docs/' + item.layer + '/' + item.id.slice(3) + '/"]')).toHaveCount(1)
  }
  await page.goto(reference)
  await expect(tree.locator('a[aria-current="page"]')).toBeVisible()
  for (const slug of ['backend/rsi-evolution', 'backend/rsi-solver-starter',
    'rfc/0003-generalized-rsi-and-solver-platform', 'adr/0010-evolution-engine-and-model-provider-boundary',
    'adr/0011-fail-closed-container-sandbox-and-scoped-code-ontology', 'adr/0012-lock-decoupled-writeback-and-stateful-rollout-hooks']) {
    await page.goto('docs/' + slug + '/')
    await expect(tree.locator('a[aria-current="page"]')).toHaveAttribute('href', prefix + 'docs/' + slug + '/')
    await expect(tree.locator('a[aria-current="page"]')).toBeVisible()
  }
})

test('all three RSI diagrams render and repaint when the reader switches theme', async ({ page }) => {
  await page.goto('docs/guides/rsi-architecture/')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const diagrams = page.locator('article').getByRole('img')
  await expect(diagrams).toHaveCount(3)
  const toggle = page.getByRole('button', { name: 'Switch to light theme' })
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await toggle.click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    for (const diagram of await diagrams.all()) {
      await expect(diagram).toBeVisible()
      await expect(diagram).toHaveAccessibleName(/^图 [123]：/)
      expect(await diagram.evaluate((img: HTMLImageElement) =>
        img.complete && img.naturalWidth > 0 && img.naturalHeight > 0 && img.clientWidth > 0 && img.clientHeight > 0)).toBe(true)
      // Sample the painted SVG background, independent of the browser's dark OS preference.
      const png = (await diagram.screenshot()).toString('base64')
      const rgb = await page.evaluate(async png => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + png
        await img.decode()
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(img, 0, 0)
        return Array.from(ctx.getImageData(2, 2, 1, 1).data).slice(0, 3)
      }, png)
      expect(rgb).toEqual(theme === 'dark' ? [12, 13, 16] : [255, 255, 255])
    }
  }
})

for (const theme of ['light', 'dark'] as const) test('diagram labels fit in ' + theme, async ({ page }) => {
  await page.emulateMedia({ colorScheme: theme })
  for (const name of ['01-rsi-architecture-overview', '02-rsi-lifecycle-flow', '03-rsi-extension-boundary']) {
    await page.goto('diagrams/rsi/' + name + '.svg')
    const collisions = await page.locator('svg text').evaluateAll(labels => {
      const boxes = labels.map(label => label.getBoundingClientRect())
      return labels.flatMap((label, i) => labels.slice(i + 1).filter((_, j) => {
        const a = boxes[i], b = boxes[i + j + 1]
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      }).map(other => [label.textContent, other.textContent]))
    })
    expect(collisions, name).toEqual([])
  }
})

test('wide workspace supports keyboard resizing and retains the committed width', async ({ page }) => {
  await page.goto('showcase/build-log/')
  await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-measured', '')
  await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-layout', 'workbench')
  const separator = page.getByRole('separator', { name: 'Resize left panel' })
  const initial = Number(await separator.getAttribute('aria-valuenow'))
  await separator.press('ArrowRight')
  await expect(separator).toHaveAttribute('aria-valuenow', String(initial + 16))
  await page.reload()
  await expect(page.locator('.ac-build-shell')).toHaveAttribute('data-measured', '')
  await expect(separator).toHaveAttribute('aria-valuenow', String(initial + 16))
  for (const [side, landmark] of [['left', 'Projects'], ['right', 'Changed files']]) {
    const panel = page.getByRole('complementary', { name: landmark, exact: true })
    const handle = panel.getByRole('separator', { name: 'Resize ' + side + ' panel' })
    const points = await handle.evaluate(el => {
      const rect = el.getBoundingClientRect()
      const y = rect.top + rect.height / 2
      return {
        x: rect.left + rect.width / 2, y,
        hittable: [0.25, 0.75].every(ratio => el.contains(document.elementFromPoint(rect.left + rect.width * ratio, y))),
      }
    })
    const bounds = (await panel.boundingBox())!
    expect(points.x).toBeCloseTo(side === 'left' ? bounds.x + bounds.width : bounds.x, 0)
    expect(points.hittable).toBe(true)
    const before = Number(await handle.getAttribute('aria-valuenow'))
    await page.mouse.move(points.x, points.y)
    await page.mouse.down()
    await page.mouse.move(points.x + (side === 'left' ? 12 : -12), points.y)
    await page.mouse.up()
    await expect(handle).toHaveAttribute('aria-valuenow', String(before + 12))
  }
})

test('shows named layout imports without changing other multi-export pages', async ({ page }) => {
  const snippet = page.locator('.ac-docs-meta .ac-MetadataStrip-import')
  await page.goto('docs/frontend/layout/')
  await expect(snippet).toHaveText("import { Stack, Inline, Grid, Surface, Divider, ActionBar, FieldGroup } from '@ancrel/ui'")
  expect(await snippet.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  await page.goto('docs/frontend/overlay/')
  await expect(snippet).toHaveText("import * as api from '@ancrel/ui'")
})

test('editorial navigation, scroll spy and container breakpoints', async ({ page }) => {
  await page.goto('docs/frontend/steps/?narrowLayout=legacy')
  const shell = page.locator('.ac-docs-shell')
  await expect(shell).toHaveAttribute('data-measured', '')
  await expect(shell).toHaveAttribute('data-layout', 'editorial')
  const bar = page.getByRole('navigation', { name: 'Workspace', exact: true })
  await expect(bar.getByRole('link')).toHaveText(['Docs', 'Components', 'Backend', 'Catalog', 'Playground', 'Tokens'])
  await expect(bar.locator('[aria-current]')).toHaveText('Components')
  await expect(shell.locator('[data-ac="ActivityRail"], [role="separator"]')).toHaveCount(0)
  await expect(shell.getByText('Inspector', { exact: true })).toHaveCount(0)
  await expect(page.locator('.ac-docs-meta [data-ac="MetadataStrip"]')).toContainText('@ancrel/ui')
  await expect(page.locator('.ac-docs-heading [data-ac="SplitButton"]')).toContainText('Copy for AI')
  const outline = page.getByRole('navigation', { name: 'On this page' })
  const links = outline.getByRole('link')
  await expect(links.first()).toHaveAttribute('aria-current', 'location')
  await page.locator('main').evaluate(main => { main.scrollTop = main.scrollHeight })
  await expect(links.last()).toHaveAttribute('aria-current', 'location')
  await page.setViewportSize({ width: 1160, height: 800 })
  await expect(outline).toBeVisible()
  await page.setViewportSize({ width: 1159, height: 800 })
  await expect(outline).toHaveCount(0)
  await expect(page.getByRole('complementary')).toHaveCount(1)
  expect((await page.locator('main').boundingBox())!.width).toBeGreaterThan(900)
})

test('quickstart step headings retain anchors and pair with source', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText(text: string) { sessionStorage.setItem('command', text) } },
  }))
  await page.goto(quickStart)
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  const step = page.locator('[data-ac="Steps"][data-layout="split"] > li').first()
  const title = step.getByRole('heading', { level: 2 })
  await expect(title).toHaveAttribute('id', /.+/)
  const code = step.locator('[data-ac="CodeBlock"][data-tone="contrast"]').first()
  expect((await code.boundingBox())!.x).toBeGreaterThan((await title.boundingBox())!.x)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Contents', exact: true })).toBeVisible()
  expect((await code.boundingBox())!.y).toBeGreaterThan((await title.boundingBox())!.y)
  const command = page.locator('article [data-ac="CodeBlock"]').first()
  const source = await command.locator('pre').textContent()
  expect(source).toContain('pnpm add -E @ancrel/tokens')
  expect(await command.locator('pre').evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
  await command.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('command'))).toBe(source)
})

test('archives retain links and notices without appearing in search', async ({ page, baseURL }) => {
  const find = await openSearchIndex(new URL('search-index.json', baseURL).href)
  const archive = nav.filter(p => p.status === 'archived')
  expect(archive).toHaveLength(15)
  for (const term of ['Wave 1b', 'ADR', 'RFC', ...archive.map(p => p.slug)]) {
    for (const hit of find(term)) expect(hit.url).not.toMatch(/\/docs\/(adr|rfc)\//)
  }
  for (const path of ['adr/0001-docs-stack', 'rfc/0003-generalized-rsi-and-solver-platform']) {
    await page.goto('docs/' + path + '/')
    await expect(page.getByRole('note')).toContainText('Historical archive')
    await expect(page.getByRole('navigation', { name: 'Page tree' }).locator('[aria-current]')).toBeVisible()
  }
})

test('finds a component in either language, navigates by keyboard and restores focus', async ({ page }) => {
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Search documentation' })
  const dialog = page.getByRole('dialog', { name: 'Search documentation' })
  const input = dialog.getByRole('combobox', { name: 'Search pages' })
  async function dismissSearch() {
    await expect(dialog).toBeVisible()
    await expect(input).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
  }
  await expect(trigger).toBeEnabled()
  await trigger.click()
  await dismissSearch()
  await page.keyboard.press('Control+k')
  await expect(input).toBeFocused()
  await input.fill('分栏')
  const result = page.getByRole('option', { name: /ResizableSplit/ })
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowUp')
  await expect(result).toHaveAttribute('aria-selected', 'true')
  await input.fill('ResizableSplit')
  await expect(result).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(reference + '$'))
  await expect(trigger).toBeEnabled()
  await page.keyboard.press('Meta+k')
  await dismissSearch()
})

test('indexes every published item and the bilingual release guides', async ({ baseURL }) => {
  const find: (query: string) => { url: string }[] = await openSearchIndex(new URL('search-index.json', baseURL).href)
  const terms = nav.filter(page => page.itemId).map(page => [page.itemId!.slice(3), page.slug])
  expect(terms).toHaveLength(items.length)
  for (const [query, slug] of [...terms, ['对话框', 'frontend/dialog'], ['统一差异', 'frontend/unified-diff-block'],
    ['任务运行时', 'backend/task-runtime'], ['内核', 'backend/rsi-kernel'],
    ['提示词', 'backend/rsi-studio-template'], ['Prompt Studio', 'backend/rsi-studio-template'],
    ['事件流', 'frontend/client-core'], ['架构', 'guides/architecture'], ['architecture', 'guides/architecture'],
    ['快速开始', 'start/vite-tailwind-v3'],
    ['Next.js', 'start/next-tailwind-v4']]) {
    expect(find(query).map(result => result.url), query).toContain('/v/' + release + '/docs/' + slug + '/')
  }
})

test('filters the catalog by URL and updates the query in place', async ({ page }) => {
  await page.goto('docs/catalog/?owner=frontend-infra&q=ResizableSplit')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await expect(page.getByRole('status').first()).toHaveText('1 of ' + items.length + ' items')
  await expect(page.getByRole('table').getByRole('link')).toHaveText('ResizableSplit')
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByRole('table').getByRole('link')).toHaveCount(items.length)
  for (const [field, value] of Object.entries({ kind: 'react-component', language: 'typescript', layer: 'frontend', stability: 'experimental', owner: 'frontend-infra' })) {
    await page.getByRole('combobox', { name: field, exact: true }).selectOption(value)
    expect(new URL(page.url()).searchParams.get(field)).toBe(value)
  }
  await page.getByLabel('Find an item').fill('Resize')
  await page.reload()
  await expect(page.getByLabel('Find an item')).toHaveValue('Resize')
  await expect(page.getByRole('table').getByRole('link')).toHaveText(['CollapsibleSplit', 'ResizableSplit'])
})

test('filters the catalog to the published backend items', async ({ page }) => {
  await page.goto('docs/catalog/?layer=backend')
  const links = page.getByRole('table').getByRole('link')
  await expect(links).toHaveText(['Research Workflow', 'RSI Evolution', 'RSI Kernel', 'RSI Solver Starter', 'RSI Studio Template', 'Task Runtime'])
})

test('preserves the catalog query and fragment through the public redirect', async ({ page, baseURL }) => {
  const path = 'docs/catalog/?layer=backend#results'
  await page.goto('/' + path)
  await expect(page).toHaveURL(new URL(path, baseURL).href)
  await expect(page.getByRole('status').first()).toHaveText(items.filter(item => item.layer === 'backend').length + ' of ' + items.length + ' items')
})

test('lists frontend playgrounds and backend contracts at the public playground URL', async ({ page, baseURL }) => {
  await page.goto('/playground/')
  await expect(page).toHaveURL(new URL('playground/', baseURL).href)
  const article = page.locator('main article')
  await expect(article.locator('a[href^="/v/' + release + '/playground/fe."]')).toHaveCount(items.filter(item => item.layer === 'frontend').length)
  const section = article.locator('section').filter({ has: page.getByRole('heading', { name: '后端契约与 CLI 示例 / Backend Contracts & CLI Examples' }) })
  const links = section.getByRole('link')
  expect(items).toHaveLength(63)
  await expect(links).toHaveCount(items.filter(item => item.layer === 'backend').length)
  for (const [id, name] of [
    ['task-runtime', 'Task Runtime'],
    ['rsi-kernel', 'RSI Kernel'],
    ['rsi-studio-template', 'RSI Studio Template'],
    ['rsi-evolution', 'RSI Evolution'],
    ['rsi-solver-starter', 'RSI Solver Starter'],
    ['research-workflow', 'Research Workflow'],
  ] as const) {
    await expect(section.getByRole('link', { name, exact: true })).toHaveAttribute('href', '/v/' + release + '/docs/backend/' + id + '/')
  }
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test('keeps main readable and stages switchable at ' + viewport.width, async ({ page }) => {
      await page.setViewportSize(viewport)
      const main = page.locator('main')
      for (const path of ['showcase/build-log/', 'docs/components/split-button/']) {
        await page.goto(path)
        await expect(main).toBeInViewport()
        expect(await main.evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThanOrEqual(320)
        expect(await main.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
        if (path.startsWith('showcase/')) {
          await expect(main.getByRole('list', { name: 'Log records' }).locator('li').first()).toBeInViewport()
        }
      }
      const stage = main.locator('[data-stage="fe.split-button"]')
      await stage.getByRole('radio', { name: 'Code', exact: true }).check()
      await expect(stage.locator('pre code')).toBeVisible()
      await expect(stage.locator('.ac-ShowcaseStage-canvas')).toBeHidden()
      await stage.getByRole('radio', { name: 'Preview', exact: true }).check()
      await expect(stage.locator('.ac-ShowcaseStage-canvas')).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Page tree' })).toBeVisible()
      await page.goto('docs/frontend/client-core/')
      await expect(page.getByRole('button', { name: 'Resume example feed' })).toBeDisabled()
    })
  }
  for (const item of items) {
    if (item.layer !== 'backend') continue
    test('reads ' + item.id + ' and its contracts', async ({ page, request }) => {
      await page.goto('docs/backend/' + item.id.slice(3) + '/')
      const article = page.locator('main > article')
      await expect(article.locator('h1').first()).toBeVisible()
      await expect(article.getByRole('heading', { name: '预期结果' })).toBeVisible()
      await expect(article.locator('.ac-docs-example pre code').first()).toHaveText(item.examples[0].code)
      await expect(article.locator('.ac-ShowcaseStage-canvas')).toHaveCount(0)
      for (const target of [item.docs, 'registry/' + item.id + '.json', item.api.contractRef]) {
        const href = '/v/' + release + '/' + target
        await expect(page.locator('a[href="' + href + '"]').first()).toBeVisible()
        expect((await request.get(href)).status()).toBe(200)
      }
    })
  }
  test('pins discovery links to the release and renders repository citations as text', async ({ page }) => {
    await page.goto('./')
    const article = page.locator('main > article')
    for (const path of ['/llms.txt', '/registry.json', '/skills/ancrel/SKILL.md']) {
      await expect(article.getByRole('link', { name: path, exact: true })).toHaveAttribute('href', '/v/' + release + path)
    }
    await page.goto('docs/adr/0001-docs-stack/')
    await expect(article.locator('code').filter({ hasText: 'Ancrel system architecture §4.1' })).toBeVisible()
    await expect(article.getByRole('link', { name: 'Ancrel system architecture §4.1' })).toHaveCount(0)
  })

  for (const path of [reference, quickStart]) test('renders readable static docs at ' + path, async ({ page, request }) => {
    await page.goto(path)
    const article = page.locator('main > article')
    await expect(article.locator('h1')).toBeVisible()
    await expect(article.locator('p').first()).toBeVisible()
    await expect(article.locator('pre code').filter({ hasText: /import|pnpm|npm/ }).first()).toBeAttached()
    if (path === quickStart) await article.locator('summary', { hasText: 'WorkspaceShell API reference' }).click()
    else await expect(article.getByText(/Focus “Resize contents”/)).toBeVisible()
    await expect(article.getByRole('table', { name: / props$/ })).toBeVisible()
    for (const label of ['Raw Markdown', 'Registry JSON']) {
      const link = page.getByRole('link', { name: new RegExp(label) })
      await expect(link).toBeVisible()
      expect((await request.get((await link.getAttribute('href'))!)).ok()).toBeTruthy()
    }
  })
})

const interactiveRecipes = ['settings-device-panel', 'companion-sidebar', 'engineering-workbench', 'editorial-teaching-card']
  .map(slug => 'docs/recipes/' + slug + '/')
const batchSize = 15
for (const theme of ['dark', 'light']) for (const width of [1440, 390]) test.describe('accessibility in ' + theme + ' at ' + width, () => {
  test.use({ viewport: { width, height: 900 } })
  // The responsive suite already covers the catalog, overview, start and component pages at 390px.
  const auditPaths = width === 1440
    ? ['docs/catalog/', ...nav.map(page => page.slug === 'index' ? './' : 'docs/' + page.slug + '/')]
    : nav.filter(p => !/^(index$|start\/|frontend\/)/.test(p.slug)).map(p => 'docs/' + p.slug + '/')
  for (let start = 0; start < auditPaths.length; start += batchSize) {
    const paths = auditPaths.slice(start, start + batchSize)
    test(`audits routes ${start + 1}–${start + paths.length} of ${auditPaths.length}`, async ({ page }) => {
      test.setTimeout(180000)
      await page.addInitScript(theme => localStorage.setItem('ac-docs:theme', theme), theme)
      for (const path of paths) {
        await page.goto(path)
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
        await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
        if (path.startsWith('docs/frontend/')) {
          await expect(page.locator('.ac-docs-example[data-stage]')).toHaveAttribute('data-demo-ready', '')
          await expect(page.locator('.ac-ShowcaseStage-canvas').first()).toBeVisible()
        }
        if (interactiveRecipes.includes(path)) {
          const preview = page.locator('[data-recipe]')
          await expect(preview.locator('[data-appearance] > .ac-Surface')).toBeVisible()
          await preview.getByRole('combobox', { name: 'Theme' }).selectOption(theme)
          await expect(preview).toHaveAttribute('data-theme', theme)
          expect(await preview.evaluate(el => el.scrollWidth - el.clientWidth), path).toBe(0)
          if (path === 'docs/recipes/companion-sidebar/') {
            const fields = preview.locator('.ac-TextInputFrame')
            await expect(fields).toHaveCount(2)
            for (const field of await fields.all()) {
              const geometry = await field.evaluate(frame => {
                const row = frame.closest('.ac-Inline')!
                const next = row.querySelector('button')!.getBoundingClientRect()
                const gap = next.left - frame.getBoundingClientRect().right
                return { overflow: row.scrollWidth - row.clientWidth, extra: gap - parseFloat(getComputedStyle(row).columnGap) }
              })
              expect(geometry.overflow).toBe(0)
              expect(Math.abs(geometry.extra)).toBeLessThan(1)
            }
          }
        }
        if (runAxe()) {
          const { violations } = await new AxeBuilder({ page }).analyze()
          expect.soft(violations.map(issue => [issue.id, issue.nodes.map(node => node.target)]), path).toEqual([])
        }
      }
    })
  }
})

test('runs the released button example alongside its static source', async ({ page }) => {
  await page.goto('docs/frontend/button/')
  await expect(page.locator('[data-stage="fe.button"]')).toHaveAttribute('data-demo-ready', '')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved', { exact: true })).toBeVisible()
  await expect(page.locator('.ac-docs-example pre code')).toContainText("from '@ancrel/ui'")
})

const mathAndRecipe = ['docs/frontend/math/', 'playground/fe.math/', 'docs/recipes/anchored-side-chat/']
for (const theme of ['light', 'dark'] as const) for (const width of [320, 1440]) {
  test.describe(`math and recipe at ${width}px in ${theme}`, () => {
    test.use({ viewport: { width, height: 900 }, colorScheme: theme })
    for (const route of mathAndRecipe) test(route, async ({ page, baseURL, request }) => {
      const errors: string[] = []
      const external: string[] = []
      const origin = new URL(baseURL!).origin
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
      await page.route(/^https?:/, route => {
        if (new URL(route.request().url()).origin === origin) return route.continue()
        external.push(route.request().url())
        return route.abort()
      })
      await page.addInitScript(theme => localStorage.setItem('ac-docs:theme', theme), theme)
      const path = route.startsWith('playground/') ? route + '?theme=' + theme : route
      await page.goto('/' + path)
      await expect(page).toHaveURL(new URL(path, baseURL).href)
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
      if (path.startsWith('docs/recipes/')) {
        const contents = width === 320 ? await openPanel(page, 'Contents') : null
        const current = page.getByRole('navigation', { name: 'Page tree' }).locator('[aria-current="page"]')
        await expect(current).toBeVisible()
        await expect(current).toHaveText('边读边问，回到原文审核变更')
        await contents?.close('Back to page')
        const raw = 'raw/recipes/anchored-side-chat.md'
        await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute('href', '/v/' + release + '/' + raw)
        const response = await request.get(raw, { headers: { Accept: 'text/markdown' } })
        expect(response.status()).toBe(200)
        expect(await response.text()).toContain('# 边读边问，回到原文审核变更')
      } else {
        if (path.startsWith('docs/')) {
          await expect(page.locator('[data-stage="fe.math"]')).toHaveAttribute('data-demo-ready', '')
          await page.getByRole('button', { name: 'Finish expression' }).click()
          await expect(page.locator('.ac-docs-example .ac-ShowcaseStage-frame output')).toHaveText('Valid expression')
        } else {
          const specimen = page.locator('.ac-play-specimen').first()
          await expect(specimen).toHaveAttribute('data-theme', theme)
          const source = page.getByRole('textbox', { name: 'source', exact: true })
          await source.fill('\\frac{1}')
          await expect(specimen.locator('output')).toContainText(/parse error/i)
          await source.fill('x^2')
          await page.getByRole('checkbox', { name: 'markdown', exact: true }).check()
          await expect(specimen.locator('output')).toHaveText('Valid expression')
        }
        await expect(page.locator('.ac-Math math').first()).toBeAttached()
        const loaded = await page.evaluate(async () => {
          const faces = Array.from(document.fonts).filter(face => face.family.includes('KaTeX'))
          await Promise.all(faces.map(face => face.load()))
          return faces.filter(face => face.status === 'loaded').length
        })
        expect(loaded).toBeGreaterThan(0)
      }
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      if (runAxe()) {
        const { violations } = await new AxeBuilder({ page }).analyze()
        expect(violations.map(issue => [issue.id, issue.nodes.map(node => node.target)])).toEqual([])
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      expect(external).toEqual([])
      expect(errors).toEqual([])
    })
  })
}

test('resumes the client-core example from a snapshot', async ({ page }) => {
  // Hold scripts until the exported button has been inspected, even on a fast host.
  let releaseScripts!: () => void
  const pending = new Promise<void>(resolve => { releaseScripts = resolve })
  await page.route('**/*.js', async route => {
    await pending
    await route.continue()
  })
  const demo = page.locator('[data-stage="fe.client-core"]')
  const resume = demo.getByRole('button', { name: 'Resume example feed' })
  try {
    await page.goto('docs/frontend/client-core/', { waitUntil: 'commit' })
    await expect(resume).toBeDisabled()
    await expect(demo).not.toHaveAttribute('data-demo-ready', '')
  } finally {
    releaseScripts()
  }
  await expect(demo).toHaveAttribute('data-demo-ready', '')
  await resume.click()
  await expect(demo.getByRole('status')).toHaveText('Before → After')
  await expect(demo.getByRole('link', { name: 'Open playground' })).toHaveAttribute('href', '/v/' + release + '/playground/fe.client-core/')
})

test('theme and density survive a reload', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await page.getByRole('button', { name: 'Compact density' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact')
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).not.toHaveAttribute('aria-pressed')
})

test('exported assets contain only public package imports', () => {
  function scan(directory: string) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) scan(path)
      else if (/\.(?:html|js|css|txt|json|map)$/.test(path)) {
        const content = readFileSync(path, 'utf8')
        expect(content, path).not.toContain('/Users/')
        expect(content, path).not.toMatch(/@ancrel\/[\w-]+\/(?:src|dist)(?:\/|\b)/)
      }
    }
  }
  scan('out')
})

for (const width of [375, 390, 767]) test('editorial keeps the original article, draft and offset at ' + width, async ({ page }) => {
  await page.goto('docs/frontend/chat-composer/')
  await expect(page.locator('.ac-docs-shell')).toHaveAttribute('data-measured', '')
  await expect(page.locator('.ac-docs-shell')).toHaveAttribute('data-layout', 'editorial')
  await expect(page.locator('[data-stage="fe.chat-composer"]')).toHaveAttribute('data-demo-ready', '')
  const input = page.locator('[data-stage="fe.chat-composer"] textarea')
  await input.fill('Keep this unsent')
  const original = await page.evaluateHandle(() => {
    const main = document.querySelector('main')!
    main.scrollTop = 160
    return { main, article: main.querySelector('article')!, input: main.querySelector('textarea')! }
  })
  async function retained() {
    expect(await original.evaluate(({ main, article, input }) => [
      main.isConnected && main === document.querySelector('main'),
      article.isConnected && article === main.querySelector('article'),
      input.isConnected && input === article.querySelector('textarea'),
      input.value, main.scrollTop, document.documentElement.scrollWidth - window.innerWidth,
    ])).toEqual([true, true, true, 'Keep this unsent', 160, 0])
  }
  await page.setViewportSize({ width, height: 812 })
  const contents = await openPanel(page, 'Contents')
  await expect(page.getByRole('navigation', { name: 'Page tree' })).toBeVisible()
  await expect(contents.dialog).toHaveAttribute('data-side', 'left')
  await retained()
  await contents.close('Back to page')
  await retained()
  const details = await openPanel(page, 'Details')
  await expect(details.dialog.getByRole('navigation', { name: 'On this page' })).toBeVisible()
  await expect(details.dialog).toHaveAttribute('data-detent', 'half')
  await retained()
  await details.close('Back to page')
  await retained()
  for (const name of ['Contents', 'Details', 'Package details']) {
    const panel = await openPanel(page, name)
    await retained()
    await panel.close('Escape')
    await retained()
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('navigation', { name: 'Page tree' })).toBeVisible()
  await retained()
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Search pages' })).toBeFocused()
})

test('pastes native page copies over a CodeBlock sentinel, during and after prefetch', async ({ page, request, baseURL, browserName }) => {
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-write'])
  const route = 'docs/frontend/code-block/'
  const raw = await (await request.get('raw/frontend/code-block.md')).text()
  const header = ['Ancrel release: ' + release, 'Page: ' + baseURL + route, 'Item: fe.code-block',
    'Package: @ancrel/ui@0.9.0', 'Registry: ' + baseURL + 'registry/fe.code-block.json'].join('\n')
  let releaseRequest!: () => void
  const pending = new Promise<void>(resolve => { releaseRequest = resolve })
  let requests = 0
  await page.route('**/raw/frontend/code-block.md', async route => {
    requests++
    await pending
    await route.continue()
  })
  await page.goto(route)
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await expect(page.locator('[data-stage="fe.code-block"]')).toHaveAttribute('data-demo-ready', '')
  await expect.poll(() => requests).toBe(1)
  const copy = (label: string) => page.getByRole('button', { name: label, exact: true }).click()
  async function paste(expected: string) {
    await page.evaluate(() => {
      const input = document.createElement('textarea')
      input.id = 'paste-target'
      document.body.append(input)
      input.focus({ preventScroll: true })
    })
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v')
    const input = page.locator('#paste-target')
    await expect(input).toHaveValue(expected)
    await input.evaluate(node => node.remove())
  }
  for (const context of [true, false]) {
    await copy('Copy command')
    await expect(page.locator('[data-stage="fe.code-block"]')).toContainText('Copied')
    await paste('pnpm test')
    if (context) {
      await copy('Copy for AI')
      await expect(page.locator('.ac-docs-copy button:disabled')).toHaveCount(2)
      releaseRequest()
    } else {
      await copy('Copy options')
      await copy('Copy Markdown')
    }
    await expect(page.locator('.ac-docs-copy [aria-live]')).toHaveText('Copied')
    await paste(context ? header + '\n\n' + raw : raw)
  }
  expect(requests).toBe(1)
})

test('offers selectable and linked recovery paths and copies non-item metadata', async ({ page, request, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText(text: string) { sessionStorage.setItem('copy', text) } },
  }))
  const route = 'docs/frontend/chip-bar/'
  await page.goto(route + '?narrowLayout=unknown')
  const raw = await (await request.get('raw/frontend/chip-bar.md')).text()
  const copy = (label: string) => page.getByRole('button', { name: label, exact: true }).click()
  const read = () => page.evaluate(() => sessionStorage.getItem('copy'))
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText() { return Promise.reject(new Error('Denied')) } },
  }))
  await copy('Copy options')
  await copy('Copy Markdown')
  await expect(page.getByLabel('Markdown to copy')).toHaveValue(raw)
  await page.route('**/raw/frontend/chip-bar.md', route => route.fulfill({ status: 503 }))
  await page.reload()
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await copy('Copy for AI')
  await expect(page.getByRole('alert').getByRole('link')).toHaveAttribute('href', '/v/' + release + '/raw/frontend/chip-bar.md')
  await page.goto('docs/guides/architecture/')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await copy('Copy for AI')
  await expect.poll(read).toContain('Registry: ' + baseURL + 'registry.json\n\n')
  await expect.poll(read).toMatch(/57 项前端组件与原语和 6 项后端运行时与演化模块，共 63 项/)
})

test('persists the 390px viewport per stage while preserving page preferences', async ({ page }) => {
  await page.goto('docs/frontend/workspace-shell/')
  const stage = page.locator('[data-stage="fe.workspace-shell"]')
  const canvas = stage.locator('.ac-ShowcaseStage-frame')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await expect(stage).toHaveAttribute('data-demo-ready', '')
  await stage.getByRole('radio', { name: 'Mobile' }).check()
  await expect(canvas).toHaveAttribute('data-density', 'touch')
  await expect(canvas.locator('.ac-WorkspaceShell')).toHaveCSS('width', '390px')
  await expect(canvas.getByRole('button', { name: 'Show sidebar' })).toBeVisible()
  await expect(page.locator('[data-stage="fe.workspace-shell.studio"] .ac-ShowcaseStage-frame')).toHaveAttribute('data-viewport', 'desktop')
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('ac-docs:stage:'))))
    .toEqual(['ac-docs:stage:fe.workspace-shell'])
  await page.reload()
  await expect(stage).toHaveAttribute('data-demo-ready', '')
  await expect(canvas).toHaveAttribute('data-viewport', 'mobile')
  await page.setViewportSize({ width: 320, height: 900 })
  await expect(page.locator('.ac-docs-shell')).toHaveAttribute('data-layout', 'editorial')
  expect(await stage.locator('.ac-ShowcaseStage-canvas').evaluate(node => [node.scrollWidth > node.clientWidth,
    document.documentElement.scrollWidth])).toEqual([false, 320])
  await stage.getByRole('radio', { name: 'Desktop' }).check()
  await expect(canvas).not.toHaveAttribute('data-density')
})

test('uses the 390px viewport with blocked storage and emits touch-sized controls', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('Blocked') } }))
  await page.goto('docs/frontend/filter-bar/')
  const stage = page.locator('[data-stage="fe.filter-bar.composed"]')
  await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
  await stage.getByRole('radio', { name: 'Mobile' }).check()
  await expect(stage.getByRole('searchbox')).toHaveCSS('font-size', '16px')
  const trigger = stage.getByRole('button', { name: /Filters \(/ })
  expect((await trigger.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await trigger.click()
  await expect(page.getByRole('dialog').getByRole('combobox')).toBeVisible()
  await expect(page.locator('.ac-Portal').last()).toHaveAttribute('data-density', 'touch')
})

test.describe('static stage navigation', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } })
  test('reserves a readable main pane before shell measurement', async ({ page }) => {
    for (const path of ['showcase/build-log/', 'docs/frontend/workspace-shell/']) {
      await page.goto(path)
      for (const width of [320, 390, 767, 768, 844, 919, 920, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        const [reading, overflow, pageOverflow] = await page.locator('main').evaluate(main => [
          main.getBoundingClientRect().width, main.scrollWidth - main.clientWidth,
          document.documentElement.scrollWidth - innerWidth,
        ])
        expect(reading, path + width).toBeGreaterThanOrEqual(320)
        expect([overflow, pageOverflow], path + width).toEqual([0, 0])
      }
    }
  })

  test('keeps Preview and Code, the page tree and release files readable', async ({ page }) => {
    await page.goto('docs/frontend/bottom-sheet/')
    const stage = page.locator('[data-stage="fe.bottom-sheet"]')
    await stage.getByRole('radio', { name: 'Code', exact: true }).check()
    await expect(stage.locator('pre code')).toBeVisible()
    await expect(stage.locator('.ac-ShowcaseStage-canvas')).toBeHidden()
    await stage.getByRole('radio', { name: 'Preview', exact: true }).check()
    await expect(stage.locator('.ac-ShowcaseStage-canvas')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Page tree' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Raw Markdown' })).toBeVisible()
  })
})

test('gallery links select a local destination without changing the article hash', async ({ page }) => {
  for (const [slug, stage, label] of [
    ['nav-tree', 'states', 'Overview'],
    ['activity-rail', 'variants', 'Logs'],
  ]) {
    await page.goto('docs/frontend/' + slug + '/')
    await expect(page.getByRole('button', { name: 'Search documentation' })).toBeEnabled()
    const link = page.locator('[data-stage="fe.' + slug + '.' + stage + '"]').getByRole('link', { name: label }).first()
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    expect(new URL(page.url()).hash).toBe('')
  }
})
