import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { pickInitialLanguage, readSavedLanguage, saveLanguage } from './language'
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, resources } from './languages'

/**
 * i18next setup. Text lives in src/i18n/<code>.json; components read it with
 * useTranslation(). English is the default; the rider's choice is remembered on this device.
 */
void i18n.use(initReactI18next).init({
  resources,
  lng: pickInitialLanguage(readSavedLanguage(), LANGUAGE_CODES),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGE_CODES,
  // React already escapes text it renders.
  interpolation: { escapeValue: false },
  // Translations are bundled, so set-up can finish before the first render.
  initAsync: false,
})

/** <html lang> drives screen-reader pronunciation, hyphenation and :lang() styles. */
function applyToDocument(code: string) {
  document.documentElement.lang = code
  document.documentElement.dir = i18n.dir(code)
}

applyToDocument(i18n.resolvedLanguage ?? DEFAULT_LANGUAGE)
i18n.on('languageChanged', applyToDocument)

/**
 * Switches the app's language and remembers the rider's choice. Remembered first, so whatever
 * reacts to the change already sees it as the rider's own choice (useAccountLanguage).
 */
export async function setLanguage(code: string): Promise<void> {
  saveLanguage(code)
  await i18n.changeLanguage(code)
}

export default i18n
