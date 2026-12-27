// Draws the app icons into public/icons. Only needed again if the logo changes: node scripts/make-icons.mjs
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

const logo = readFileSync('public/favicon.svg', 'utf8')

// Android cuts a maskable icon into a circle or another shape, and only the middle 80% is safe.
// The iPhone fills transparent parts with black. So both get a full background and a smaller ball.
const icons = [
  { file: 'icon-192.png', size: 192, ball: '100%', background: 'transparent' },
  { file: 'icon-512.png', size: 512, ball: '100%', background: 'transparent' },
  { file: 'maskable-192.png', size: 192, ball: '64%', background: '#1a2947' },
  { file: 'maskable-512.png', size: 512, ball: '64%', background: '#1a2947' },
  { file: 'apple-touch-icon.png', size: 180, ball: '74%', background: '#1a2947' },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
for (const { file, size, ball, background } of icons) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`
    <style>
      body { margin: 0; height: 100vh; display: grid; place-items: center; background: ${background} }
      svg { width: ${ball} }
    </style>${logo}`)
  await page.screenshot({ path: `public/icons/${file}`, omitBackground: true })
}
await browser.close()
