import { expect, test } from '@playwright/test'
import { logInAsNewFan, newEmail, PASSWORD } from './fan'

// Both tests use sandbox. It only moves when the admin bowls, so the next over cannot start in the middle.

test('a guest signs up and predicts the next over', async ({ page }) => {
  await page.goto('/matches/sandbox')
  await page.getByRole('tab', { name: 'Predict' }).click()
  await page.getByRole('link', { name: 'Log in to predict' }).click()
  await page.getByRole('link', { name: 'Sign up' }).click()

  // A mistake first: the message belongs to its field.
  await page.getByLabel('Name').fill('Test Fan')
  await page.getByLabel('Email').fill(newEmail())
  await page.getByLabel('Password').fill('short')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await expect(page.getByLabel('Password')).toBeFocused()
  await expect(page.getByLabel('Password')).toHaveAccessibleDescription(/must be at least 8 characters/)

  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign up' }).click()

  // Back on the tab where the fan came from.
  await expect(page.getByRole('tab', { name: 'Predict' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: /6–10/ }).click()
  await expect(page.getByText('Your pick is saved. It cannot be changed.')).toBeVisible()
  await expect(page.getByText('You picked 6–10')).toBeVisible()

  await page.reload()
  await page.getByRole('tab', { name: 'Predict' }).click()
  await expect(page.getByRole('button', { name: /6–10/ })).toHaveAttribute('aria-pressed', 'true')
})

test('an abusive chat message is blocked, explained, and nobody else sees it', async ({ page, request }) => {
  await logInAsNewFan(page, request)
  await page.goto('/matches/sandbox#chat')
  const field = page.getByLabel('Your message')
  // From the local word list, which blocks before any AI is asked.
  const text = `you are a bastard ${Date.now()}`
  await field.fill(text)
  await field.press('Enter')

  await expect(page.getByRole('alert')).toBeVisible()
  await expect(field).toHaveValue(text)
  await expect(field).toHaveAccessibleDescription(new RegExp((await page.getByRole('alert').textContent())!.slice(0, 20)))
  await expect(page.getByRole('listitem').filter({ hasText: text })).toHaveCount(0)
  expect(await (await request.get('/api/matches/sandbox/chat')).text()).not.toContain(text)
})
