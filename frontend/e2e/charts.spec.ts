import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

async function openCharts(page: Page) {
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  await page.getByRole('button', { name: 'Charts' }).click()
  await expect(page.getByRole('img', { name: /^Line chart/ })).toBeVisible()
}

test('the charts fit from 320 px on, can be tapped, and axe finds no serious issue', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('tablist')).toBeVisible()
  await openCharts(page)
  for (const width of [320, 360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(page.getByRole('img', { name: /^Bar chart/ })).toBeVisible()
    const problems = await page.evaluate(() => {
      const found = document.documentElement.scrollWidth > innerWidth ? ['scrolls sideways'] : []
      for (const button of document.querySelectorAll('button')) {
        const { width, height } = button.getBoundingClientRect()
        if (width < 44 || height < 44) found.push(`${button.textContent} is ${width} x ${height}`)
      }
      return found
    })
    expect(problems, `at ${width} px`).toEqual([])
  }
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([])
})

test('the numbers of the charts are those of the scorecard', async ({ page, request }) => {
  // The demo goes on between two requests, so ask until both answers are from the same ball.
  let details, overs
  do {
    details = await (await request.get('/api/matches/demo')).json()
    overs = await (await request.get('/api/matches/demo/overs')).json()
  } while (details.match.lastSeq !== overs.lastSeq)
  details.scorecard.forEach((card: { runs: number; wickets: number; extras: number }, i: number) => {
    const sum = (key: string) => overs.innings[i].overs.reduce((all: number, over: Record<string, number>) => all + over[key], 0)
    expect([sum('runs'), sum('wickets'), sum('extras')]).toEqual([card.runs, card.wickets, card.extras])
  })

  await page.goto('/')
  await openCharts(page)
  await expect(page.getByRole('table', { name: /^Innings 1/ })).toBeAttached()
})
