import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { setGuest } from '../features/auth/guest'
import { restartKnownRidesForTests } from '../features/rideOut/knownRides'
import i18n from '../i18n'
import { restartKeptForTests } from '../lib/kept/kept'
import { resources } from './translations'

// Every language is there at once; the app loads only the one it shows (src/i18n/index.ts).
for (const [code, { translation }] of Object.entries(resources)) {
  i18n.addResourceBundle(code, 'translation', translation)
}
await i18n.changeLanguage('en')

// No test reaches Realtime: live updates come from a fake the tests can fire. The app also reads
// where the rider stands on their rides at every start: none, unless a test says otherwise.
vi.mock('../lib/api/riderLive', () => import('./riderLiveFake'))
vi.mock('../lib/api/rideStates', () => ({ myRideStates: vi.fn(async () => []) }))

// Photos are shown from object URLs, which jsdom lacks (and Node's version wants Node blobs):
// stand-ins with unique, recognisable addresses.
let objectUrls = 0
URL.createObjectURL = () => `blob:test/${++objectUrls}`
URL.revokeObjectURL = () => {}

beforeEach(() => {
  // Tests start as a returning guest, so the app opens on Home (the first-launch rule, which
  // shows Sign in, is tested on its own).
  setGuest(true)
})

afterEach(async () => {
  cleanup()
  // Every test starts in English with nothing remembered.
  localStorage.clear()
  restartKnownRidesForTests()
  restartKeptForTests()
  if (i18n.resolvedLanguage !== 'en') await i18n.changeLanguage('en')
})
