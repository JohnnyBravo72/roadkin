import type { TFunction } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { hasLanguage, loadLanguage } from '.'

/**
 * Texts in someone else's language: an emergency contact's. Until that file is there (usually it
 * is: the app fetches every language soon after it starts), and if it can't be, in the rider's own
 * language, so a text to a contact is never empty or a key.
 */
export function useTextsIn(codes: readonly string[]): (code: string) => TFunction {
  const { i18n } = useTranslation()
  const [, setLoaded] = useState(0)
  const missing = codes.filter((code) => !hasLanguage(code)).join()

  useEffect(() => {
    if (!missing) return
    let current = true
    for (const code of missing.split(',')) {
      void loadLanguage(code).then(
        () => current && setLoaded((n) => n + 1),
        () => {},
      )
    }
    return () => {
      current = false
    }
  }, [missing])

  return (code) => i18n.getFixedT(hasLanguage(code) ? code : i18n.language)
}
