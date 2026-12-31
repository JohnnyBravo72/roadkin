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
  // The layout tests go through many screens, each at five widths (helpers.ts, expectWordsFit).
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    // Every failed attempt keeps its trace and a screenshot in test-results/, also when a retry
    // then passes (a flaky test), so a one-off failure can be diagnosed: CI uploads them as the
    // "playwright-results" artifact; open a trace with `npx playwright show-trace <trace.zip>`.
    // A light trace: each step with its timing, the network, the console and the source, but no
    // filmstrip or DOM snapshot of every step, which doubled the suite's time and made the long
    // every-screen tests time out. The screenshot and error-context.md show the page as it failed.
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false, sources: true },
    screenshot: 'only-on-failure',
    // No screen is ever caught halfway through its slide or fade (project owner, 29 Dec 2026): the
    // app switches its motion off for riders who ask for less. A test about motion itself turns it
    // back on: test.use({ reducedMotion: 'no-preference' }).
    reducedMotion: 'reduce',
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
      // A made-up push key, so the app offers notifications (pushCheck.spec.ts).
      env: { ...fakeSupabaseEnv, VITE_VAPID_PUBLIC_KEY: 'made-up' },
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
