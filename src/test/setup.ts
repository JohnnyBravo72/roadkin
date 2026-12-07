import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { setGuest } from '../features/auth/guest'
import i18n from '../i18n'

// No test reaches Realtime: live Friends updates come from a fake the tests can fire.
vi.mock('../lib/api/kinLive', () => import('./kinLiveFake'))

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
  if (i18n.resolvedLanguage !== 'en') await i18n.changeLanguage('en')
})
