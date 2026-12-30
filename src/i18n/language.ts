import { DEFAULT_LANGUAGE } from './languages'

/** Where the rider's language choice is kept (this device only). */
export const LANGUAGE_STORAGE_KEY = 'roadkin.language'

/** localStorage, or undefined where it is blocked (some private modes throw on access). */
function storage(): Storage | undefined {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** The language the rider chose earlier, if any. */
export function readSavedLanguage(): string | null {
  try {
    return storage()?.getItem(LANGUAGE_STORAGE_KEY) ?? null
  } catch {
    return null
  }
}

/** Remembers the rider's choice. Fails silently where storage is unavailable. */
export function saveLanguage(code: string): void {
  try {
    storage()?.setItem(LANGUAGE_STORAGE_KEY, code)
  } catch {
    // Storage full or blocked: the app still works, it just won't remember.
  }
}

/** The phone's own language, e.g. 'lv' for lv-LV. */
const phoneLanguage = () => (navigator.language || '').slice(0, 2).toLowerCase()

/**
 * The saved choice if we still offer that language, else the phone's language if we have it, else
 * English (project owner, 30 Dec 2026). src/start/start.js picks by the same rule.
 */
export function pickInitialLanguage(
  saved: string | null,
  available: readonly string[],
  phone: string = phoneLanguage(),
): string {
  if (saved !== null && available.includes(saved)) return saved
  return available.includes(phone) ? phone : DEFAULT_LANGUAGE
}
