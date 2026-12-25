import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import pushWorker from '../../public/push-sw.js?raw'
import tokens from '../styles/tokens.css?raw'
import { pwaOptions, THEME_COLOR } from './pwaOptions'

describe('PWA set-up', () => {
  it('has the manifest we specified', () => {
    expect(pwaOptions.manifest).toMatchObject({
      name: 'RoadKin',
      short_name: 'RoadKin',
      background_color: '#0F0D0C',
      theme_color: '#0F0D0C',
      display: 'standalone',
      orientation: 'portrait',
    })
  })

  it('keeps the theme colour equal to --night (manifest and <meta name="theme-color">)', () => {
    const night = /--night:\s*(#[0-9a-f]{6})/i.exec(tokens)?.[1]
    expect(night?.toLowerCase()).toBe(THEME_COLOR.toLowerCase())
    expect(indexHtml).toContain(`<meta name="theme-color" content="${THEME_COLOR}" />`)
  })

  it('offers 192 and 512 icons and a maskable 512 icon', () => {
    const icons = pwaOptions.manifest ? pwaOptions.manifest.icons : []
    expect(icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: '192x192', src: 'pwa-192x192.png' }),
        expect.objectContaining({ sizes: '512x512', src: 'pwa-512x512.png' }),
        expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
      ]),
    )
  })

  it('asks before updating instead of reloading by itself', () => {
    expect(pwaOptions.registerType).toBe('prompt')
  })

  it('caches nothing at runtime: no Supabase or other API responses, no chat or reported photos', () => {
    expect(pwaOptions.workbox?.runtimeCaching ?? []).toEqual([])
    // Nor does the push part of the service worker (M9b, D83: reported photos never in a cache).
    expect(pushWorker).not.toMatch(/\bcaches\b|addEventListener\(\s*['"]fetch/)
  })

  it('leaves what reads QR codes out of the offline shell: only riders who scan download it', () => {
    expect(pwaOptions.workbox?.globIgnores).toContain('**/qrDecoder-*.js')
  })

  it('leaves the map library out of the offline shell: it downloads when a map opens', () => {
    expect(pwaOptions.workbox?.globIgnores).toEqual(
      expect.arrayContaining(['**/maplibre-*.js', '**/maplibre-*.css']),
    )
  })

  it("keeps Sign in's background clip out of the offline shell: installing doesn't download it", () => {
    expect(pwaOptions.workbox?.globIgnores).toContain('**/media/**')
    // Not that it would match anyway: the clip and its poster aren't among the cached kinds.
    expect(pwaOptions.workbox?.globPatterns?.join(' ')).not.toMatch(/mp4|jpe?g/)
  })

  it('keeps the OpenStreetMap places out of the offline shell: they load when needed (M12)', () => {
    expect(pwaOptions.workbox?.globPatterns?.join(' ')).not.toMatch(/geojson|json/)
  })

  it('loads the push part of the service worker, and keeps it out of the offline shell', () => {
    expect(pwaOptions.workbox?.importScripts).toEqual(['push-sw.js'])
    expect(pwaOptions.workbox?.globIgnores).toContain('**/push-sw.js')
  })

  it('serves the app shell for any address offline', () => {
    expect(pwaOptions.workbox?.navigateFallback).toBe('index.html')
  })

  it('has no service worker in development', () => {
    expect(pwaOptions.devOptions?.enabled).toBe(false)
  })
})
