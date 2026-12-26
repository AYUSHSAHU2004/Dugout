import { defineConfig, devices } from '@playwright/test'

/**
 * Tests in a real browser, against the whole app. Start it first with "docker compose up --build".
 * The address is fixed to this computer, so the tests can never run against the live site by mistake.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:8080',
    // The Chrome that is already installed, so there is no browser to download.
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], viewport: { width: 360, height: 740 }, channel: 'chrome' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, testMatch: ['live.spec.ts', 'a11y.spec.ts'] },
  ],
})
