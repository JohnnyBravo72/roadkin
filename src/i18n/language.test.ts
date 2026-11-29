import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n, { setLanguage } from '.'
import {
  LANGUAGE_STORAGE_KEY,
  pickInitialLanguage,
  readSavedLanguage,
  saveLanguage,
} from './language'
import { LANGUAGES, languageCodeFromPath } from './languages'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('available languages', () => {
  it('lists English first, then Latvian, with their own names', () => {
    expect(LANGUAGES[0]).toEqual({ code: 'en', name: 'English' })
    expect(LANGUAGES).toContainEqual({ code: 'lv', name: 'Latviešu' })
  })

  it('names each language after its file', () => {
    expect(languageCodeFromPath('./lv.json')).toBe('lv')
    expect(languageCodeFromPath('/src/i18n/lt.json')).toBe('lt')
  })
})

describe('starting language', () => {
  it('is English when nothing was chosen', () => {
    expect(pickInitialLanguage(null, ['en', 'lv'])).toBe('en')
  })

  it('is the language the rider chose earlier', () => {
    expect(pickInitialLanguage('lv', ['en', 'lv'])).toBe('lv')
  })

  it('falls back to English if the saved language is no longer offered', () => {
    expect(pickInitialLanguage('de', ['en', 'lv'])).toBe('en')
  })

  it('is English in a fresh test run, with <html lang> set', () => {
    expect(i18n.resolvedLanguage).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })
})

describe('remembering the choice', () => {
  it('saves to and reads from localStorage', () => {
    expect(readSavedLanguage()).toBeNull()
    saveLanguage('lv')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('lv')
    expect(readSavedLanguage()).toBe('lv')
  })

  it('keeps working when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(() => saveLanguage('lv')).not.toThrow()
    expect(readSavedLanguage()).toBeNull()
  })
})

describe('setLanguage', () => {
  it('switches the text, sets <html lang> and remembers the choice', async () => {
    await setLanguage('lv')

    expect(i18n.t('nav.home')).toBe('Sākums')
    expect(document.documentElement.lang).toBe('lv')
    expect(document.documentElement.dir).toBe('ltr')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('lv')
  })
})
