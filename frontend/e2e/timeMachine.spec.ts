import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

async function openScorecard(page: Page) {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  await expect(page.getByRole('slider')).toBeVisible()
}

const news = (page: Page) => page.getByTestId('time-news')

test('with the keyboard to an older ball and back, while the match goes on', async ({ page, request }) => {
  await openScorecard(page)
  const slider = page.getByRole('slider')
  await expect(slider).toHaveAttribute('aria-valuetext', 'Live')
  const latest = Number(await slider.getAttribute('max'))
  await slider.focus()
  // Fast enough that the slider never counts as stopped in between.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
  await expect(news(page)).toContainText(', not live.')

  // The table shows what the server says about this ball, and the feed says the same about its score.
  const seq = Number(await slider.inputValue())
  expect(seq).toBeGreaterThanOrEqual(latest - 3)
  const { balls } = await (await request.get(`/api/matches/demo/balls?since=${seq - 1}`)).json()
  await expect(page.getByText(`Viewing over ${balls[0].score.overs}, not live`)).toBeVisible()
  const details = await (await request.get(`/api/matches/demo/scorecard?atSeq=${seq}`)).json()
  const card = details.scorecard.at(-1)
  const heading = page.getByRole('region', { name: `Innings ${card.innings}` }).getByRole('heading')
  await expect(heading).toHaveText(`${card.battingTeam}${card.runs}/${card.wickets} (${card.overs})`)

  // Two balls later the slider is longer, and the fan is still at the same ball.
  await expect.poll(async () => Number(await slider.getAttribute('max'))).toBeGreaterThanOrEqual(latest + 2)
  expect(Number(await slider.inputValue())).toBe(seq)
  await page.getByRole('button', { name: 'Back to live' }).press('Enter')
  await expect(page.getByText(/not live/)).toHaveCount(0)
  await expect(slider).toHaveAttribute('aria-valuetext', 'Live')
})

test('it fits from 320 px on, can be tapped, and axe finds no serious issue', async ({ page }) => {
  await openScorecard(page)
  await page.getByRole('button', { name: 'Previous ball' }).click()
  await expect(news(page)).toContainText(', not live.')
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 740 })
    const problems = await page.evaluate(() => {
      const found = document.documentElement.scrollWidth > innerWidth ? ['scrolls sideways'] : []
      for (const element of document.querySelectorAll('button, input')) {
        const { width, height } = element.getBoundingClientRect()
        if (width < 44 || height < 44) found.push(`${element.textContent} is ${width} x ${height}`)
      }
      return found
    })
    expect(problems, `at ${width} px`).toEqual([])
  }
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])
})
