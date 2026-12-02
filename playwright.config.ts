import { defineConfig, devices } from '@playwright/test'
import { fakeSupabaseEnv, guestStorage } from './e2e/fakeSupabase.ts'

// Its own port, never reused: a dev server started by hand (npm run dev, port 5173) talks to the
// real Supabase project, and tests must only ever see the fake one.
const DEV_PORT = 5174
// The PWA (service worker, offline shell) only exists in production builds. They are tested
// exactly as GitHub Pages serves them: built and served under /roadkin/.
const PREVIEW_PORT = 4173
const PAGES_BASE = '/roadkin/'

const DEV_ORIGIN = `http://localhost:${DEV_PORT}`
const PREVIEW_ORIGIN = `http://localhost:${PREVIEW_PORT}`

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
      use: { ...phone, baseURL: DEV_ORIGIN, storageState: guestStorage(DEV_ORIGIN) },
    },
    {
      // Installability, offline shell, precache and the /roadkin/ base path: against the
      // GitHub Pages build. Tests use relative URLs ('quest', not '/quest').
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: {
        ...phone,
        baseURL: `${PREVIEW_ORIGIN}${PAGES_BASE}`,
        storageState: guestStorage(PREVIEW_ORIGIN),
      },
    },
  ],
  webServer: [
    {
      command: `npm run dev -- --port ${DEV_PORT} --strictPort`,
      url: DEV_ORIGIN,
      reuseExistingServer: false,
      env: fakeSupabaseEnv,
    },
    {
      // Always a fresh build, so the service worker matches the code under test.
      command: `npm run build:pages && npm run preview:pages -- --port ${PREVIEW_PORT} --strictPort`,
      url: `${PREVIEW_ORIGIN}${PAGES_BASE}`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: fakeSupabaseEnv,
    },
  ],
})
