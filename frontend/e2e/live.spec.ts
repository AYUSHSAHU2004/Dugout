import { expect, test } from '@playwright/test'
import { feedSeqs } from './fan'

test('a guest sees a new ball arrive, without a reload', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible()
  const [newest] = await feedSeqs(page)
  expect(newest).toBeGreaterThan(0)

  const nextBall = page.locator(`[data-seq="${newest + 1}"]`)
  await expect(nextBall).toBeVisible({ timeout: 5000 })
  // Not only a number: the row says what happened, and has its line of commentary.
  await expect(nextBall.getByRole('img')).toHaveAttribute('aria-label', /.+/)
  await expect(nextBall.locator('p.italic')).not.toBeEmpty()
})

test('after a time offline every missed ball is there once', async ({ page, context, request }) => {
  await page.goto('/')
  const pill = (text: string | RegExp) => page.getByRole('status').filter({ hasText: text })
  await expect(pill('Live')).toBeVisible()

  await context.setOffline(true)
  await expect(pill('Offline')).toBeVisible()
  await expect(page.getByText('You are offline. Missed balls load when you are back.')).toBeVisible()
  const [lastBefore] = await feedSeqs(page)
  await page.waitForTimeout(8000)
  expect((await feedSeqs(page))[0]).toBe(lastBefore)

  await context.setOffline(false)
  await expect(pill(/^Caught up \d+ balls$/)).toBeVisible()
  const seqs = await feedSeqs(page)
  expect(seqs[0]).toBeGreaterThanOrEqual(lastBefore + 2)
  // Counting down by one from the newest: no hole and no repeat.
  expect(seqs).toEqual(seqs.map((_, i) => seqs[0] - i))

  // And they are the balls that the server has.
  const { balls } = await (await request.get(`/api/matches/demo/balls?since=${lastBefore}`)).json()
  for (const ball of balls.filter((one: { seq: number }) => one.seq <= seqs[0])) {
    await expect(page.locator(`[data-seq="${ball.seq}"]`)).toContainText(
      `${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`,
    )
  }
})
