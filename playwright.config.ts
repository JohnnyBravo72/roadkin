import { defineConfig, devices } from '@playwright/test'

const DEV_PORT = 5173
// The PWA (service worker, offline shell) only exists in production builds. They are tested
// exactly as GitHub Pages serves them: built and served under /roadkin/.
const PREVIEW_PORT = 4173
const PAGES_BASE = '/roadkin/'

const phone = {
  ...devices['Desktop Chrome'],
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
}

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    trace: 'on-first-retry',
  },
  projects: [
    {
      // Mobile first: design and test at 390×844 (CLAUDE.md). Runs against the dev server.
      name: 'phone',
      testIgnore: /pwa\.spec\.ts/,
      use: { ...phone, baseURL: `http://localhost:${DEV_PORT}` },
    },
    {
      // Installability, offline shell, precache and the /roadkin/ base path: against the
      // GitHub Pages build. Tests use relative URLs ('quest', not '/quest').
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: { ...phone, baseURL: `http://localhost:${PREVIEW_PORT}${PAGES_BASE}` },
    },
  ],
  webServer: [
    {
      command: `npm run dev -- --port ${DEV_PORT} --strictPort`,
      url: `http://localhost:${DEV_PORT}`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // Always a fresh build, so the service worker matches the code under test.
      command: `npm run build:pages && npm run preview:pages -- --port ${PREVIEW_PORT} --strictPort`,
      url: `http://localhost:${PREVIEW_PORT}${PAGES_BASE}`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
})
