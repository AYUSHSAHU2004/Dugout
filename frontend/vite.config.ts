import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { globSync, readFileSync, writeFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/**
 * Writes dist/sw.js after the build: the list of all built files, then sw.js. The version is a hash of their
 * content. So if anything in the UI changes, sw.js changes too, and that is how a browser notices a new version.
 */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    closeBundle() {
      // On Windows the paths come with backslashes.
      const files = globSync('**/*.*', { cwd: 'dist' }).map((file) => file.replaceAll('\\', '/')).sort()
      const hash = createHash('sha256')
      for (const file of files) hash.update(file).update(readFileSync(`dist/${file}`))
      const version = hash.digest('hex').slice(0, 12)
      const paths = files.map((file) => `/${file}`)
      const head = `const VERSION = '${version}'\nconst FILES = ${JSON.stringify(paths)}\n\n`
      writeFileSync('dist/sw.js', head + readFileSync('sw.js', 'utf8'))
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: {
    // In development the UI runs on Vite and the API runs on Spring Boot.
    proxy: {
      '/api': 'http://localhost:8080',
      '/ws': { target: 'ws://localhost:8080', ws: true },
    },
  },
  test: {
    // The tests run in Node, with a simulated browser page.
    environment: 'jsdom',
    // The tests in e2e/ belong to Playwright.
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
