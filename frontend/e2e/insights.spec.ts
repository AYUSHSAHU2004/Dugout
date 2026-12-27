import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { hit, makeMatch, out, times } from '../src/live/testMatch'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** The insights need complete matches. A new database has none yet, so the answer with all balls is made up here. */
const matches = [1, 2, 3].flatMap((run) =>
  makeMatch(run, (run - 1) * 200 + 1, [...times(97, hit(1)), ...times(3, out('caught'))], times(100, hit(run - 1))),
)
const balls = [...matches, makeMatch(4, 601, [hit(1)], [hit(1)])[0]]

test('insights open from a name, fit from 320 px on, can be tapped, and axe finds no serious issue', async ({ page }) => {
  let requests = 0
  await page.route('**/api/matches/demo/balls?since=0', (route) => {
    requests++
    return route.fulfill({ json: { balls, oldestSeq: 1, latestSeq: 601 } })
  })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  const scorecard = page.getByRole('region', { name: 'Innings 1' })
  const player = scorecard.getByRole('table', { name: 'Batting' }).getByRole('button').first()
  const team = scorecard.getByRole('heading').getByRole('button')

  for (const [name, heading] of [[player, 'In short'], [team, 'Results']] as const) {
    await name.click()
    const dialog = page.getByRole('dialog')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(name).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog.getByText(/^Last 3 matches in the Dugout demo/)).toBeVisible()
    await expect(dialog.getByRole('heading', { name: heading })).toBeVisible()
    for (const width of [320, 360, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const problems = await page.evaluate(() => {
        const box = document.querySelector('dialog')!
        const found = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : []
        if (box.scrollWidth > box.clientWidth) found.push('the dialog scrolls sideways')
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
    await page.setViewportSize({ width: 360, height: 740 })
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
  }
  expect(requests).toBe(1)
})
