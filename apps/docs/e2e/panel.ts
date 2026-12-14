import { expect, type Locator, type Page } from '@playwright/test'

export async function openPanel(page: Page, name: string, scope: Page | Locator = page) {
  const trigger = scope.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name, exact: true })
  await trigger.click()
  // The portal mounts after the trigger click. Wait for FocusScope to take focus.
  await expect(dialog).toBeVisible()
  await expect(dialog.locator(':focus')).toBeVisible()
  return {
    dialog,
    async close(action: 'Escape' | 'Back to page') {
      if (action === 'Escape') await page.keyboard.press('Escape')
      else await dialog.getByRole('button', { name: action }).click()
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    },
  }
}
