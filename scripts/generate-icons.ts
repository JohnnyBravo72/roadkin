/**
 * Generates the PWA icons and favicon from the logo into public/ (npm run icons).
 * The source in prototype/ is only read. Re-run after replacing the logo; commit the results.
 *
 * - pwa-64/192/512: the logo as is (rounded tile, transparent corners)
 * - maskable-icon-512: the whole tile at 60 % on a solid background, so it stays inside the
 *   safe circle (80 % diameter) that Android crops maskable icons to
 * - apple-touch-icon-180: the logo on a solid background (iOS has no transparency)
 * - favicon.ico (48 px)
 */
import { readFile } from 'node:fs/promises'
import { generateAssets } from '@vite-pwa/assets-generator/api/generate-assets'
import { instructions } from '@vite-pwa/assets-generator/api/instructions'
import { THEME_COLOR } from '../src/pwa/pwaOptions.ts'

const SOURCE = 'prototype/img/logo.png'
const OUT = 'public'

const assets = await instructions({
  imageResolver: () => readFile(SOURCE),
  imageName: 'logo.png',
  preset: {
    transparent: { sizes: [64, 192, 512], favicons: [[48, 'favicon.ico']], padding: 0 },
    maskable: { sizes: [512], padding: 0.4, resizeOptions: { background: THEME_COLOR } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background: THEME_COLOR } },
  },
  faviconPreset: '2023',
  htmlLinks: { xhtml: false, includeId: false },
  basePath: '/',
  resolveSvgName: (name) => name,
})

await generateAssets(assets, true, OUT, (message) => console.log(message))
