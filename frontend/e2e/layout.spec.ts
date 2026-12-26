import { expect, test } from '@playwright/test'
import { logInAsNewFan } from './fan'

test('no tab scrolls sideways, and everything to tap is at least 44 px', async ({ page, request }) => {
  await logInAsNewFan(page, request)
  for (const width of [320, 360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')
    await expect(page.getByRole('tablist')).toBeVisible()
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click()
      const problems = await page.evaluate(() => {
        const found = document.documentElement.scrollWidth > innerWidth ? ['scrolls sideways'] : []
        for (const element of document.querySelectorAll('a, button, input')) {
          const { width, height } = element.getBoundingClientRect()
          if (width < 44 || height < 44) found.push(`${element.textContent} is ${width} x ${height}`)
        }
        return found
      })
      expect(problems, `${await tab.textContent()} at ${width} px`).toEqual([])
    }
  }
})

test('the chat input stays on the screen when the keyboard of the phone opens', async ({ page, request }) => {
  await logInAsNewFan(page, request)
  await page.goto('/matches/sandbox#chat')
  const field = page.getByLabel('Your message')
  await field.click()
  // On Android the keyboard makes the page lower (interactive-widget in index.html). This does the same.
  await page.setViewportSize({ width: 360, height: 400 })
  await expect(field).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Send' })).toBeInViewport({ ratio: 1 })
})
