import { useEffect, useRef } from 'react'
import i18n, { setLanguage } from '../../i18n'
import { readSavedLanguage } from '../../i18n/language'
import { DEFAULT_LANGUAGE, LANGUAGE_CODES } from '../../i18n/languages'
import { saveAccountLanguage, type AuthUser } from '../../lib/api/auth'

/**
 * Keeps the language saved on the rider's account in step with the app, so auth emails (sign-in
 * codes, password resets) come in the rider's language (PROJECT_PLAN.md M2, decision X):
 * - a device where the rider never chose a language follows the account (a new phone);
 * - otherwise the app's language is saved on the account when they differ: after signing in,
 *   and whenever a signed-in rider switches language.
 * A save that fails (offline) is tried again at the next start or switch, not in a loop.
 */
export function useAccountLanguage(user: AuthUser | null): void {
  /**
   * Saves already asked for since the last switch, as `${riderId}:${onAccount}>${code}`: a new
   * value on the account (another device, a new sign-in) makes it a new save.
   */
  const asked = useRef(new Set<string>())

  useEffect(() => {
    if (!user) return

    function sync() {
      if (!user) return
      const current = i18n.resolvedLanguage ?? DEFAULT_LANGUAGE
      const onAccount = user.language
      if (onAccount === current) return

      const deviceChose = readSavedLanguage() !== null
      if (!deviceChose && onAccount !== undefined && LANGUAGE_CODES.includes(onAccount)) {
        void setLanguage(onAccount)
        return
      }

      const key = `${user.id}:${onAccount ?? ''}>${current}`
      if (asked.current.has(key)) return
      asked.current.add(key)
      void saveAccountLanguage(current)
    }

    // A switch is the rider's own choice: always save it, also back to a language saved earlier
    // while the app was open. `asked` only stops repeats when the same account is re-sent
    // unchanged (a token refresh) and a save keeps failing.
    function onSwitch() {
      asked.current.clear()
      sync()
    }

    sync()
    i18n.on('languageChanged', onSwitch)
    return () => i18n.off('languageChanged', onSwitch)
  }, [user])
}
