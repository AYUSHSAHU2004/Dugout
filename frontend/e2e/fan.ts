import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const PASSWORD = 'only-for-local-tests'

/** scripts/clean-test-data.sh finds accounts with such an email. The number keeps parallel tests apart. */
export function newEmail(): string {
  return `check-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}@example.com`
}

/** Makes an account over the API and logs the page in, for tests that are not about the signup form. */
export async function logInAsNewFan(page: Page, request: APIRequestContext) {
  const answer = await request.post('/api/auth/signup', {
    data: { email: newEmail(), password: PASSWORD, name: 'Test Fan' },
  })
  expect(answer.status()).toBe(201)
  await page.addInitScript((session) => localStorage.setItem('dugout.session', session), await answer.text())
}

/** The seq of every ball in the feed, newest first. */
export function feedSeqs(page: Page): Promise<number[]> {
  return page.locator('[data-seq]').evaluateAll((rows) => rows.map((row) => Number(row.getAttribute('data-seq'))))
}
