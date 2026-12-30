import react from '@vitejs/plugin-react'
import { copyFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { buildStamp } from './scripts/buildStamp.ts'
import { startScreen } from './scripts/startScreen.ts'
import { pwaOptions } from './src/pwa/pwaOptions.ts'

/**
 * GitHub Pages has no SPA fallback: it serves 404.html for unknown paths. Shipping a copy of
 * index.html as 404.html makes deep links like /roadkin/quest open the app (the router then
 * shows the right screen). Kept out of the precache in pwaOptions.
 */
function spaFallback404(): Plugin {
  let outDir = 'dist'
  return {
    name: 'roadkin:spa-fallback-404',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html'))
    },
  }
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

/** The plugin's virtual module only exists with the plugin: unit tests and the Android app get this. */
const pwaStub = {
  'virtual:pwa-register/react': fileURLToPath(
    new URL('./src/test/pwaRegisterStub.ts', import.meta.url),
  ),
}

// https://vite.dev/config/
// The base path is '/' here; GitHub Pages builds pass --base=/roadkin/ (npm run build:pages).
// `--mode android` (npm run build:android) builds the same app for the Android wrap: no service
// worker, no 404 page, into dist-android/.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    startScreen(),
    ...(mode === 'android' ? [] : [VitePWA(pwaOptions), spaFallback404()]),
  ],
  build: { outDir: mode === 'android' ? 'dist-android' : 'dist' },
  resolve: { alias: mode === 'android' ? pwaStub : {} },
  // The map library is only imported when a map opens. Prepared when the dev server starts, so
  // the first map doesn't make the dev server reload the page (and the e2e tests with it).
  optimizeDeps: { include: ['maplibre-gl'] },
  // Shown in Settings › About: the version and, in GitHub Actions, the last commit that changed
  // the app (scripts/buildStamp.ts), so a docs-only push builds the same app.
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_BUILD__: JSON.stringify(process.env.GITHUB_ACTIONS === 'true' ? buildStamp() : ''),
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: [
      'src/**/*.test.{ts,tsx}',
      'scripts/**/*.test.ts',
      // Edge Functions: their logic, with a fake Supabase (entry files need Deno).
      'supabase/functions/**/*.test.ts',
    ],
    // A made-up Supabase address: unit tests never reach a real project (sign-in calls are
    // mocked; with no saved session the client makes no requests).
    env: {
      VITE_SUPABASE_URL: 'https://supabase.test',
      VITE_SUPABASE_ANON_KEY: 'unit-test-anon-key',
    },
    // Vitest blanks CSS files by default. Tests that read CSS as text (`?raw`: tokens.css,
    // fonts.css and the font packages in fonts.test.ts) need the real file.
    css: { include: [/src\/styles\/tokens\.css/, /\.css\?raw$/] },
    alias: pwaStub,
  },
}))
