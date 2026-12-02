import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { setGuest } from '../features/auth/guest'
import i18n from '../i18n'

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
