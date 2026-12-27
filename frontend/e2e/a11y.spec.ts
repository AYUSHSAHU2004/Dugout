import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { logInAsNewFan } from './fan'

// While something fades in, axe would measure its half visible colours.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** Fills the chat, the picks and the leaderboard. With an empty database axe would only see "nothing here yet". */
async function fillTabs(page: Page) {
  const createdAt = '2026-01-01T10:00:00Z'
  const pick = { matchId: 'demo', run: 1, innings: 1, bucket: '6-10', points: null, overRuns: null, createdAt }
  const answers = {
    chat: { messages: [1, 2, 3].map((id) => ({ id, matchId: 'demo', userId: id, name: 'Asha', text: 'Well played', createdAt })) },
    leaderboard: { leaderboard: [1, 2, 3].map((rank) => ({ rank, userId: rank, name: 'Asha', points: 13, exact: 1, played: 2 })) },
    'predictions/me': {
      predictions: [
        { ...pick, id: 4, over: 5, status: 'open' },
        { ...pick, id: 3, over: 4, status: 'scored', points: 10, overRuns: 7 },
        { ...pick, id: 2, over: 3, status: 'scored', points: 3, overRuns: 5 },
        { ...pick, id: 1, over: 2, status: 'void' },
      ],
      points: 13, exact: 1, played: 2,
    },
  }
  for (const [path, json] of Object.entries(answers)) {
    await page.route(`**/api/matches/demo/${path}`, (route) => route.fulfill({ json }))
  }
  // The real answer, because it must be about the over that is being bowled, but with a crowd.
  await page.route('**/api/matches/demo/predictions/pulse?*', async (route) => {
    const response = await route.fetch()
    const picks = { '0-5': 2, '6-10': 5, '11+': 1 }
    await route.fulfill({ response, json: { ...(await response.json()), fans: 8, picks } })
  })
}

async function expectNoSeriousIssues(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
  expect(serious.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(', ')}`), where).toEqual([])
}

for (const who of ['guest', 'fan']) {
  test(`axe finds no serious issue on any tab, as a ${who}`, async ({ page, request }) => {
    if (who === 'fan') await logInAsNewFan(page, request)
    await fillTabs(page)
    await page.goto('/')
    await expect(page.getByRole('tablist')).toBeVisible()
    for (const tab of await page.getByRole('tab').all()) {
      await tab.click()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      const name = (await tab.textContent())!
      if (name === 'Chat') await expect(page.getByText('Well played')).toHaveCount(3)
      if (name === 'Predict' && who === 'fan') await expect(page.getByText('+10 Exact')).toBeVisible()
      if (name === 'Predict') await expect(page.getByText(/63%, 5 fans/)).toBeVisible()
      await expectNoSeriousIssues(page, name)
    }
  })
}

test('axe finds no serious issue on the login and signup pages, also with errors', async ({ page }) => {
  for (const [path, button] of [['/login', 'Log in'], ['/signup', 'Sign up']]) {
    await page.goto(path)
    await expectNoSeriousIssues(page, path)
    await page.getByRole('button', { name: button }).click()
    await expect(page.getByRole('alert').first()).toBeVisible()
    await expectNoSeriousIssues(page, `${path} with errors`)
  }
})
