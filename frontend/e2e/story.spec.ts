import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { extra, hit, makeMatch, out, times } from '../src/live/testMatch'
import { makeDetails } from '../src/live/testServer'
import type { Ball } from '../src/types'

/** A made-up match, so that the test decides when it ends. The over with all kinds of balls is the best one. */
const best = [hit(6), extra('wide', 1), hit(4), out('run_out'), hit(6), extra('noball', 1, 6), hit(6), out('caught')]
const match = makeMatch(1, 1, [...times(12, hit(1)), ...best, ...times(6, hit(0))], [...times(20, hit(1)), hit(4)])
const next = makeMatch(2, match.length + 1, times(60, hit(1)), [hit(1)])

/** Plays the server for the match "demo", from the first balls on. */
async function openMatch(page: Page, first: Ball[]) {
  const stored = [...first]
  let socket: WebSocketRoute | undefined
  let connections = 0
  await page.route('**/api/matches/demo', (route) => route.fulfill({ json: makeDetails(stored.at(-1)!.seq) }))
  await page.route('**/api/matches/demo/balls?since=*', (route) => {
    const since = Number(new URL(route.request().url()).searchParams.get('since'))
    return route.fulfill({ json: { balls: stored.filter((ball) => ball.seq > since), oldestSeq: 1, latestSeq: stored.at(-1)!.seq } })
  })
  await page.route('**/api/matches/demo/summary', (route) => route.fulfill({ json: { summaries: [] } }))
  await page.routeWebSocket('**/ws?*', (route) => {
    connections++
    socket = route
    const latestSeq = stored.at(-1)!.seq
    route.send(JSON.stringify({ type: 'hello', latestSeq, match: makeDetails(latestSeq) }))
  })
  // Like the real server. After 12 seconds without a message the page would connect again.
  const presence = setInterval(() => socket?.send(JSON.stringify({ type: 'presence', matchId: 'demo', count: 1 })), 5000)
  page.on('close', () => clearInterval(presence))
  await page.goto('/')
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible()
  return {
    connections: () => connections,
    bowl(balls: Ball[]) {
      stored.push(...balls)
      for (const ball of balls) socket!.send(JSON.stringify(ball))
    },
  }
}

const card = (page: Page) => page.getByRole('button', { name: /see the story/i })
const title = (page: Page) => page.getByRole('dialog').getByRole('heading', { level: 3 })

/** What does not fit on a screen of this size, or is too small to tap. */
async function problemsAt(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  return page.getByRole('dialog').evaluate((box) => {
    const slide = box.querySelector('[role=group]')!
    const found = [document.documentElement, box, slide].some((one) => one.scrollWidth > one.clientWidth) ? ['scrolls sideways'] : []
    for (const button of box.querySelectorAll('button')) {
      const { width, height, right, bottom } = button.getBoundingClientRect()
      if (width < 44 || height < 44) found.push(`${button.textContent} is ${width} x ${height}`)
      if (!slide.contains(button) && (right > innerWidth || bottom > innerHeight)) found.push(`${button.textContent} is cut off`)
    }
    return found
  })
}

test('the slides move by themselves, wait while held, and the fan comes back to the same place', async ({ page }) => {
  const server = await openMatch(page, match.slice(0, -1))
  await expect(card(page)).toHaveCount(0)
  server.bowl(match.slice(-1))
  await expect(card(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()

  // Four balls later the fan has scrolled a bit. So new balls wait behind the button, and the card stays there.
  server.bowl(next.slice(0, 4))
  await expect(page.locator('[data-seq]')).toHaveCount(match.length + 4)
  await page.mouse.wheel(0, 130)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(130)
  await page.waitForTimeout(300) // The new rows have come to rest.
  const place = await card(page).boundingBox()
  await card(page).click()
  await expect(title(page)).toHaveText('Result')

  const box = (await page.getByRole('group').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(6500)
  await expect(title(page)).toHaveText('Result')
  await page.mouse.up()
  await expect(title(page)).toHaveText('Top batter', { timeout: 7000 })

  server.bowl(next.slice(4, 9))
  await expect(page.getByTestId('story-live')).toHaveText('Live nowTeam A 9/0 (1.3)')
  await page.mouse.wheel(0, 500) // Nothing behind the story moves.
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(await page.evaluate(() => scrollY)).toBe(130)
  expect(await card(page).boundingBox()).toEqual(place)
  await expect(card(page)).toBeFocused()
  await expect(page.getByRole('button', { name: '5 new balls' })).toBeVisible()
  await expect(page.getByTestId('catch-up')).toHaveCount(0)
  expect(server.connections()).toBe(1)
})

test('with the keyboard, offline, and without problems at any width', async ({ page, context }) => {
  test.slow() // axe looks at each of the 6 slides.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openMatch(page, [...match, ...next.slice(0, 5)])
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  await expect(card(page)).toBeVisible()
  await context.setOffline(true)
  await card(page).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: /Match story/ })
  await expect(dialog.getByTestId('story-live')).toContainText('Offline')

  const titles: string[] = []
  for (let i = 0; i < 6; i++) {
    titles.push((await title(page).textContent())!)
    if (titles[i] === 'Turning point') await dialog.getByRole('button', { name: 'How we chose this' }).click()
    for (const [width, height] of [[320, 568], [360, 740], [740, 360]]) {
      expect(await problemsAt(page, width, height), `${titles[i]} at ${width} px`).toEqual([])
    }
    await page.setViewportSize({ width: 360, height: 740 })
    const { violations } = await new AxeBuilder({ page }).include('dialog').analyze()
    expect(violations, titles[i]).toEqual([])
    await page.keyboard.press('ArrowRight')
  }
  expect(titles).toEqual(['Result', 'Top batter', 'Best bowler', 'Best over', 'Turning point', 'Player of the Match'])

  // The focus never leaves the dialog. The browser's own controls (the body here) can be in between.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement!.closest('dialog') !== null)).toBe(true)
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(card(page)).toBeFocused()

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('complementary').getByRole('button', { name: /see the story/i }).click()
  expect(await problemsAt(page, 1280, 800)).toEqual([])
})
