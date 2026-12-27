import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// While something fades in, axe would measure its half visible colours.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const card = (page: Page) => page.getByTestId('catch-up')
const KEY = 'dugout.lastSeen.demo'

test('after 18 seconds offline the card has the same numbers as the server', async ({ page, context, request }) => {
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await context.setOffline(true)
  await page.waitForTimeout(18_000)
  const lastSeen = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), KEY)
  await context.setOffline(false)
  await expect(card(page)).toBeVisible()

  const text = (await card(page).textContent())!
  const missed = Number(text.match(/You missed (\d+) balls/)![1])
  expect(missed).toBeGreaterThanOrEqual(6)
  const { balls } = await (await request.get(`/api/matches/demo/balls?since=${lastSeen.seq}`)).json()
  const newest = balls[missed - 1]
  expect(newest.seq).toBe(lastSeen.seq + missed)
  expect(text).toContain(`${newest.score.runs}/${newest.score.wickets} (${newest.score.overs})`)

  // The text for screen readers stays the same while the match goes on, so it is read out once.
  const news = await page.getByTestId('catch-up-news').textContent()
  await expect(page.locator(`[data-seq="${newest.seq + 2}"]`)).toBeVisible()
  expect(await page.getByTestId('catch-up-news').textContent()).toBe(news)
})

test('it fits at 320 px, axe finds nothing, and the keyboard goes from the card to the first missed ball', async ({
  page, request,
}) => {
  const { latestSeq } = await (await request.get('/api/matches/demo/balls?since=0')).json()
  const { balls } = await (await request.get(`/api/matches/demo/balls?since=${latestSeq - 21}`)).json()
  // As if this device had seen the match up to this ball and was then closed.
  await page.addInitScript(([key, ball]) => localStorage.setItem(key, ball), [KEY, JSON.stringify(balls[0])])
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  await expect(card(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const button of await card(page).getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])

  await card(page).getByRole('button', { name: 'Show missed balls' }).focus()
  await page.keyboard.press('Enter')
  const firstMissed = page.locator(`[data-seq="${balls[0].seq + 1}"]`)
  await expect(firstMissed).toBeFocused()
  await expect(firstMissed).toBeInViewport()
  await expect(card(page)).toHaveCount(0)
})
