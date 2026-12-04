import { useTranslation } from 'react-i18next'

/**
 * A day as the rider's language writes it: 11 December / 11. decembris. The app's English is
 * British (day before month), which plain 'en' doesn't give.
 */
export function useLongDate(): (iso: string) => string {
  const { i18n } = useTranslation()
  const locale = i18n.language === 'en' ? 'en-GB' : i18n.language
  return (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(new Date(iso))
}
