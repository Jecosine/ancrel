import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { Stack, Inline, Grid, Surface, Divider, ActionBar, FieldGroup } from './index.js'

afterEach(cleanup)

it('Stack defaults to a gap-spaced column and maps align/gap/padding to data attributes', () => {
  const { container, rerender } = render(<Stack>content</Stack>)
  const el = container.firstElementChild!
  expect(el.tagName).toBe('DIV')
  expect(el.getAttribute('data-ac')).toBe('Stack')
  expect(el.getAttribute('data-gap')).toBe('gap')
  expect(el.getAttribute('data-padding')).toBe('none')
  rerender(<Stack as="section" gap="section" align="center" padding="inset">content</Stack>)
  const section = container.firstElementChild!
  expect(section.tagName).toBe('SECTION')
  expect(section.getAttribute('data-gap')).toBe('section')
  expect(section.getAttribute('data-align')).toBe('center')
  expect(section.getAttribute('data-padding')).toBe('inset')
})

it('Inline defaults to center-aligned wrapping row and reflects justify/wrap', () => {
  const { container, rerender } = render(<Inline>a</Inline>)
  const el = container.firstElementChild!
  expect(el.getAttribute('data-ac')).toBe('Inline')
  expect(el.getAttribute('data-gap')).toBe('snug')
  expect(el.getAttribute('data-align')).toBe('center')
  expect(el.getAttribute('data-justify')).toBe('start')
  expect(el.getAttribute('data-wrap')).toBe('true')
  rerender(<Inline justify="between" wrap={false}>a</Inline>)
  const row = container.firstElementChild!
  expect(row.getAttribute('data-justify')).toBe('between')
  expect(row.getAttribute('data-wrap')).toBe('false')
})

it('Grid only forwards minColumn when columns is auto', () => {
  const { container, rerender } = render(<Grid>a</Grid>)
  expect(container.firstElementChild!.getAttribute('data-columns')).toBe('auto')
  expect(container.firstElementChild!.getAttribute('data-min-column')).toBe('field')
  rerender(<Grid columns={2}>a</Grid>)
  expect(container.firstElementChild!.getAttribute('data-columns')).toBe('2')
  expect(container.firstElementChild!.hasAttribute('data-min-column')).toBe(false)
})

it('Surface defaults to a panel with inset padding, md-equivalent panel radius, and a hairline border', () => {
  const { container, rerender } = render(<Surface>a</Surface>)
  const el = container.firstElementChild!
  expect(el.getAttribute('data-tone')).toBe('panel')
  expect(el.getAttribute('data-padding')).toBe('inset')
  expect(el.getAttribute('data-radius')).toBe('panel')
  expect(el.getAttribute('data-border')).toBe('hairline')
  rerender(<Surface as="article" tone="sunken" radius="sm" border="none">a</Surface>)
  const article = container.firstElementChild!
  expect(article.tagName).toBe('ARTICLE')
  expect(article.getAttribute('data-tone')).toBe('sunken')
  expect(article.getAttribute('data-radius')).toBe('sm')
  expect(article.getAttribute('data-border')).toBe('none')
})

it('Divider renders an hr that is presentational by default and exposes orientation', () => {
  const { container, rerender } = render(<Divider />)
  const hr = container.firstElementChild!
  expect(hr.tagName).toBe('HR')
  expect(hr.getAttribute('role')).toBe('presentation')
  expect(hr.getAttribute('aria-hidden')).toBe('true')
  expect(hr.getAttribute('data-orientation')).toBe('horizontal')
  rerender(<Divider orientation="vertical" decorative={false} />)
  const vertical = container.firstElementChild!
  expect(vertical.getAttribute('role')).toBeNull()
  expect(vertical.getAttribute('aria-hidden')).toBeNull()
  expect(vertical.getAttribute('data-orientation')).toBe('vertical')
  expect(vertical.getAttribute('aria-orientation')).toBe('vertical')
})

it('ActionBar defaults to a trailing-justified row and prefixes a divider when asked', () => {
  const { container, rerender } = render(<ActionBar><button type="button">Cancel</button></ActionBar>)
  const bar = container.firstElementChild!
  expect(bar.getAttribute('data-ac')).toBe('ActionBar')
  expect(bar.getAttribute('data-justify')).toBe('end')
  expect(container.querySelector('hr')).toBeNull()
  rerender(<ActionBar divider><button type="button">Cancel</button></ActionBar>)
  const group = container.firstElementChild!
  expect(group.getAttribute('data-ac')).toBe('ActionBarGroup')
  expect(group.firstElementChild?.tagName).toBe('HR')
  expect(group.querySelector('[data-ac="ActionBar"]')).not.toBeNull()
})

it('FieldGroup renders as a fieldset with a legend when a title is given, and a plain div otherwise', () => {
  const { rerender } = render(
    <FieldGroup title="Connection" description="How requests reach the provider.">
      <div>field a</div>
    </FieldGroup>,
  )
  expect(screen.getByRole('group', { name: 'Connection' })).not.toBeNull()
  expect(screen.getByText('How requests reach the provider.').tagName).toBe('DIV')
  rerender(<FieldGroup><div>field a</div></FieldGroup>)
  expect(screen.queryByRole('group')).toBeNull()
})

it('FieldGroup columns="form" marks the body for the 2-column container query', () => {
  const { container } = render(
    <FieldGroup columns="form"><div>a</div><div>b</div></FieldGroup>,
  )
  const body = container.querySelector('.ac-FieldGroupBody')
  expect(body?.getAttribute('data-columns')).toBe('form')
})
