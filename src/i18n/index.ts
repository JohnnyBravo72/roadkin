import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { pickInitialLanguage, readSavedLanguage, saveLanguage } from './language'
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, loadTranslation } from './languages'

/**
 * i18next setup. Text lives in src/i18n/<code>.json; components read it with useTranslation().
 * The app starts in the rider's choice remembered on this device, else the phone's language, else
 * English. main.tsx waits for startLanguage() before it draws anything.
 */
void i18n.use(initReactI18next).init({
  resources: {},
  lng: pickInitialLanguage(readSavedLanguage(), LANGUAGE_CODES),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: LANGUAGE_CODES,
  // React already escapes text it renders.
  interpolation: { escapeValue: false },
  initAsync: false,
})

/** <html lang> drives screen-reader pronunciation, hyphenation and :lang() styles. */
function applyToDocument(code: string) {
  document.documentElement.lang = code
  document.documentElement.dir = i18n.dir(code)
}

applyToDocument(i18n.language)
i18n.on('languageChanged', applyToDocument)

async function load(code: string): Promise<void> {
  if (i18n.hasResourceBundle(code, 'translation')) return
  i18n.addResourceBundle(code, 'translation', await loadTranslation(code))
}

/** The texts of the language the app starts in, also when it was switched on the first screen. */
export async function startLanguage(): Promise<void> {
  const wanted = () => pickInitialLanguage(readSavedLanguage(), LANGUAGE_CODES)
  let code = wanted()
  await load(code)
  while (code !== wanted()) await load((code = wanted()))
  await i18n.changeLanguage(code)
}

/**
 * Switches the app's language and remembers the rider's choice. Remembered first, so whatever
 * reacts to the change already sees it as the rider's own choice (useAccountLanguage). False when
 * the language couldn't be downloaded: nothing changes then.
 */
export async function setLanguage(code: string): Promise<boolean> {
  try {
    await load(code)
  } catch {
    return false
  }
  saveLanguage(code)
  await i18n.changeLanguage(code)
  return true
}

export default i18n
