import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// All questions go to sandbox. It only moves when the admin bowls.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

/** Replaces the speech recognition of Chrome. A test says what is "heard" with window.fakeSpeech. */
async function openWithFakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      start() {
        Object.assign(window, { fakeSpeech: this })
        setTimeout(() => (this as any).onstart())
      }
      stop() {
        setTimeout(() => (this as any).onend())
      }
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition })
  })
  await page.goto('/matches/sandbox')
  await page.getByRole('tab', { name: 'Ask' }).click()
}

const hear = (page: Page, transcript: string) =>
  page.evaluate((text) => (window as any).fakeSpeech.onresult({ results: [[{ transcript: text }]] }), transcript)

async function expectNoProblems(page: Page, where: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
  expect(serious.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(', ')}`), where).toEqual([])
  const layout = await page.evaluate(() => {
    const found = document.documentElement.scrollWidth > innerWidth ? ['scrolls sideways'] : []
    for (const element of document.querySelectorAll('button, input')) {
      const { width, height } = element.getBoundingClientRect()
      if (width < 44 || height < 44) found.push(`${element.textContent} is ${width} x ${height}`)
    }
    return found
  })
  expect(layout, where).toEqual([])
}

test('a spoken Hindi question gets its answer from the server, with the keyboard only', async ({ page }) => {
  await openWithFakeSpeech(page)
  const field = page.getByRole('textbox', { name: 'Your question' })
  await page.getByRole('button', { name: 'हिन्दी' }).focus()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Shift+Tab') // To English.
  await page.keyboard.press('Shift+Tab') // To the microphone.
  await expect(page.getByRole('button', { name: 'Speak your question' })).toBeFocused()

  await page.keyboard.press('Space')
  await expect(page.getByTestId('voice-status')).toHaveText('Listening, speak now')
  expect(await page.evaluate(() => (window as any).fakeSpeech.lang)).toBe('hi-IN')
  await hear(page, 'स्कोर')
  await expect(field).toHaveValue('स्कोर')
  await hear(page, 'स्कोर क्या है')
  await expect(field).toHaveValue('स्कोर क्या है')

  await expect(page.getByRole('button', { name: 'Stop listening' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('voice-status')).toContainText('Check the text, then tap Ask')
  await expect(page.getByRole('heading', { name: 'स्कोर क्या है' })).toHaveCount(0) // Not sent yet.

  const answered = page.waitForResponse('**/api/matches/sandbox/ask')
  await field.press('Enter')
  expect(await (await answered).json()).toMatchObject({ grounded: true, intent: 'SCORE' })
  await expect(page.getByRole('heading', { name: 'स्कोर क्या है' })).toBeVisible()
})

test('axe, tap targets and width are fine in every state of the voice input', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await openWithFakeSpeech(page)
  await page.getByRole('button', { name: 'Read answers aloud' }).click()
  await expectNoProblems(page, 'idle')

  await page.getByRole('button', { name: 'Speak your question' }).click()
  await expect(page.getByTestId('voice-status')).toHaveText('Listening, speak now')
  await expectNoProblems(page, 'listening')

  await hear(page, 'score')
  await page.getByRole('button', { name: 'Stop listening' }).click()
  await expect(page.getByTestId('voice-status')).toContainText('Check the text')
  await expectNoProblems(page, 'heard')

  await page.getByRole('button', { name: 'Speak your question' }).click()
  await expect(page.getByTestId('voice-status')).toHaveText('Listening, speak now')
  await page.evaluate(() => {
    const speech = (window as any).fakeSpeech
    speech.onerror({ error: 'not-allowed' })
    speech.onend()
  })
  await expect(page.getByRole('alert')).toContainText('The microphone is blocked')
  await expectNoProblems(page, 'blocked')
})

test('no response header takes the microphone away from the page', async ({ page }) => {
  const headers = (await page.goto('/'))!.headers()
  expect(headers['permissions-policy']).toBeUndefined()
  expect(headers['feature-policy']).toBeUndefined()
  expect(await page.evaluate(() => (document as any).featurePolicy.allowsFeature('microphone'))).toBe(true)
})
