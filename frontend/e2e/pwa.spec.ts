import { expect, test, type Page } from '@playwright/test'
import { startDeployServer } from './deployServer'
import { feedSeqs } from './fan'

const pill = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text })
const banner = (page: Page) => page.getByText(/^Offline, last updated \d+:\d+\s[AP]M$/)

/** Opens the page and waits until the service worker has saved the files of the app. */
async function openLive(page: Page) {
  await page.goto('/')
  await expect(pill(page, 'Live')).toBeVisible()
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
}

const scriptOf = (page: Page) => page.locator('script[src^="/assets/"]').getAttribute('src')

/** Like switching to another app and back. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('opened without a network, the app shows the saved match, and later every missed ball', async ({
  page, context, request,
}) => {
  await openLive(page)
  await context.setOffline(true)
  await page.reload()

  // The saved match, and nothing that looks live.
  await expect(banner(page)).toBeVisible()
  await expect(pill(page, 'Offline')).toBeVisible()
  await expect(pill(page, /^Live$/)).toHaveCount(0)
  const saved = await feedSeqs(page)
  expect(saved.length).toBeGreaterThan(5)
  await page.getByRole('tab', { name: 'Scorecard' }).click()
  await expect(page.getByRole('table', { name: 'Batting' }).first()).toBeVisible()
  await page.getByRole('tab', { name: 'Predict' }).click()
  await expect(page.getByText('You are offline. Predictions need internet.')).toBeVisible()
  await page.getByRole('tab', { name: 'Chat' }).click()
  await expect(page.getByText('You are offline. The chat needs internet.')).toBeInViewport({ ratio: 1 })
  await page.getByRole('tab', { name: 'Ask' }).click()
  await expect(page.getByText(/Questions need internet/)).toBeVisible()

  await page.getByRole('tab', { name: 'Feed' }).click()
  await page.waitForTimeout(6000)
  expect(await feedSeqs(page)).toEqual(saved)

  await context.setOffline(false)
  await expect(pill(page, /^Caught up \d+ balls$/)).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
  const seqs = await feedSeqs(page)
  expect(seqs[0]).toBeGreaterThanOrEqual(saved[0] + 2)
  // From the newest ball down to the oldest saved one: no hole and no repeat.
  expect(seqs).toEqual(seqs.map((_, i) => seqs[0] - i))
  expect(seqs.at(-1)).toBe(saved.at(-1))

  // And they are the balls that the server has.
  const { balls } = await (await request.get(`/api/matches/demo/balls?since=${saved[0]}`)).json()
  for (const ball of balls.filter((one: { seq: number }) => one.seq <= seqs[0])) {
    await expect(page.locator(`[data-seq="${ball.seq}"]`)).toContainText(
      `${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`,
    )
  }
})

test('if the server says that the saved balls are too old, the feed starts again with the newest', async ({
  page, context,
}) => {
  let sendReset = false
  await page.routeWebSocket(/\/ws/, (socket) => {
    const server = socket.connectToServer()
    server.onMessage((message) => {
      socket.send(message)
      if (sendReset) socket.send(JSON.stringify({ type: 'reset', matchId: 'demo', oldestSeq: 1 }))
      sendReset = false
    })
  })
  await openLive(page)
  await context.setOffline(true)
  await page.reload()
  await expect(banner(page)).toBeVisible()

  sendReset = true
  await context.setOffline(false)
  await expect(pill(page, 'Live')).toBeVisible()
  await expect(banner(page)).toHaveCount(0)
  await expect(page.getByText(/^You were away for a long time/)).toBeVisible()
  const seqs = await feedSeqs(page)
  expect(seqs).toEqual(seqs.map((_, i) => seqs[0] - i))
})

test('the API is never answered from the cache', async ({ page, context }) => {
  await openLive(page)
  await page.reload() // Now the service worker is in charge of the page.
  await expect(pill(page, 'Live')).toBeVisible()
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)

  const paths = ['/api/health', '/api/matches', '/api/matches/demo', '/api/matches/demo/balls?since=0']
  for (const path of paths) {
    const answer = page.waitForResponse((response) => response.url().endsWith(path))
    await page.evaluate((url) => fetch(url), path)
    expect((await answer).fromServiceWorker(), path).toBe(false)
  }

  const cached = await page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname)
    }
    return urls
  })
  expect(cached).toContain('/index.html')
  expect(cached.filter((path) => /^\/(api|ws)/.test(path))).toEqual([])

  await context.setOffline(true)
  for (const path of paths) {
    const failed = await page.evaluate((url) => fetch(url).then(() => false, () => true), path)
    expect(failed, path).toBe(true)
  }
})

test('after a deploy an open page offers the new version, and gets it with one tap', async ({ page }) => {
  const server = await startDeployServer()
  try {
    await page.goto(server.url)
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    const oldScript = await scriptOf(page)
    await comeBack(page)
    await page.waitForTimeout(500)
    await expect(page.getByText('New version available')).toHaveCount(0)

    server.deploy()
    await comeBack(page)
    await expect(page.getByText('New version available')).toBeVisible()
    expect(await scriptOf(page)).toBe(oldScript) // Nothing reloads by itself.
    await page.getByRole('button', { name: 'Refresh' }).click()
    await expect.poll(() => scriptOf(page)).toBe('/assets/index-NEW.js')
    await expect(page.getByRole('tablist')).toBeVisible()
    await comeBack(page)
    await page.waitForTimeout(500)
    await expect(page.getByText('New version available')).toHaveCount(0)

    // The saved files are the new ones too, and the old ones are gone.
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['dugout-new'])
    server.stop()
    await page.reload()
    await expect(page.getByRole('tablist')).toBeVisible()
    expect(await scriptOf(page)).toBe('/assets/index-NEW.js')
  } finally {
    server.stop()
  }
})

test('whoever ignores the message gets the new version with the next visit', async ({ page }) => {
  const server = await startDeployServer()
  try {
    await page.goto(server.url)
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    server.deploy()
    await page.goto(server.url)
    expect(await scriptOf(page)).toBe('/assets/index-NEW.js')
  } finally {
    server.stop()
  }
})

test('without IndexedDB and service workers the app works as before', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: undefined })
    delete (Navigator.prototype as { serviceWorker?: unknown }).serviceWorker
  })
  await page.goto('/')
  await expect(pill(page, 'Live')).toBeVisible()
  expect(await page.evaluate(() => 'serviceWorker' in navigator)).toBe(false)
  const [newest] = await feedSeqs(page)
  await expect(page.locator(`[data-seq="${newest + 2}"]`)).toBeVisible()
  expect(errors).toEqual([])
})

test('Chrome accepts the app as installable, with all icons', async ({ page, context, request }) => {
  await openLive(page)
  const chrome = await context.newCDPSession(page)
  const { errors } = await chrome.send('Page.getAppManifest')
  expect(errors).toEqual([])
  const { installabilityErrors } = await chrome.send('Page.getInstallabilityErrors')
  // Playwright's windows are private ones, and those can never install an app.
  expect(installabilityErrors.map((error) => error.errorId).filter((id) => id !== 'in-incognito')).toEqual([])

  const manifest = await (await request.get('/manifest.json')).json()
  expect(manifest).toMatchObject({ name: 'Dugout', display: 'standalone', start_url: '/' })
  const appleIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  for (const path of [appleIcon!, ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
    expect((await request.get(path)).headers()['content-type'], path).toBe('image/png')
  }
})

test('the install button appears only when the browser offers it, and asks only when tapped', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await openLive(page)
  const button = page.getByRole('button', { name: 'Install' })
  await expect(button).toHaveCount(0)
  await page.evaluate(() => {
    const offer = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(offer, { prompt: async () => { document.title = 'asked' } })
    dispatchEvent(offer)
    document.title = `own banner stopped: ${offer.defaultPrevented}`
  })
  await expect(button).toBeVisible()
  await expect(page).toHaveTitle('own banner stopped: true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button.click()
  await expect(page).toHaveTitle('asked')
  await expect(button).toHaveCount(0)
})
