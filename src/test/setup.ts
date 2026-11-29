import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import i18n from '../i18n'

afterEach(async () => {
  cleanup()
  // Every test starts in English with nothing remembered.
  localStorage.clear()
  if (i18n.resolvedLanguage !== 'en') await i18n.changeLanguage('en')
})
