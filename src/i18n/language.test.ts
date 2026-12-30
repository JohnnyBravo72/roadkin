import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n, { setLanguage } from '.'
import {
  LANGUAGE_STORAGE_KEY,
  pickInitialLanguage,
  readSavedLanguage,
  saveLanguage,
} from './language'
import { LANGUAGES } from './languages'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('available languages', () => {
  it('lists English first, then Latvian, with their own names', () => {
    expect(LANGUAGES[0]).toEqual({ code: 'en', name: 'English' })
    expect(LANGUAGES).toContainEqual({ code: 'lv', name: 'Latviešu' })
  })
})

describe('starting language', () => {
  it("is the phone's language when nothing was chosen, else English", () => {
    expect(pickInitialLanguage(null, ['en', 'lv', 'ru'], 'lv')).toBe('lv')
    expect(pickInitialLanguage(null, ['en', 'lv', 'ru'], 'ru')).toBe('ru')
    expect(pickInitialLanguage(null, ['en', 'lv', 'ru'], 'de')).toBe('en')
  })

  it('is the language the rider chose earlier', () => {
    expect(pickInitialLanguage('lv', ['en', 'lv', 'ru'], 'ru')).toBe('lv')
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
