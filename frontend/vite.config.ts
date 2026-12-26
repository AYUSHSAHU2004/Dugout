import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
