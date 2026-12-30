import { useTranslation } from 'react-i18next'
import { setLanguage } from '../i18n'
import { LANGUAGES } from '../i18n/languages'
import { useToast } from './toast/toastContext'
import './LanguageSwitch.css'

interface LanguageSwitchProps {
  /** Id of a visible label for the group; otherwise the group is labelled "Language". */
  labelledBy?: string
}

/**
 * The prototype's language pill (EN | LV | RU). Lists every language file automatically.
 * Each option is announced as e.g. "LV Latviešu", in its own language.
 */
export function LanguageSwitch({ labelledBy }: LanguageSwitchProps) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const current = i18n.resolvedLanguage

  async function choose(code: string) {
    if (code === current) return
    if (await setLanguage(code)) toast(i18n.getFixedT(code)('language.changed'))
    else toast(t('language.failed'), { icon: 'alert' })
  }

  return (
    <div
      className="lang"
      role="group"
      aria-label={labelledBy ? undefined : t('language.label')}
      aria-labelledby={labelledBy}
    >
      {LANGUAGES.map(({ code, name }) => (
        <button
          key={code}
          type="button"
          className="lang__option hit"
          lang={code}
          // Starts with the visible code, so voice control ("tap LV") still matches.
          aria-label={`${code.toUpperCase()} ${name}`}
          aria-pressed={code === current}
          onClick={() => void choose(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
