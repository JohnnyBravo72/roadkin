import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './SignInScreen.css'

/** Sign in placeholder (prototype #login, without the background video). Accounts arrive in M1. */
export function SignInScreen() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  useDocumentTitle(t('screens.signIn.title'))

  return (
    <div className="wrap signin">
      {/* First row, level with the SOS pill: wordmark, then the language switch beside SOS. */}
      <div className="first-row signin__top">
        <p className="signin__brand">
          {t('app.brandRoad')}
          <span>{t('app.brandKin')}</span>
        </p>
        <LanguageSwitch />
      </div>
      <div className="signin__hero">
        <span className="eyebrow signin__eyebrow">{t('screens.signIn.eyebrow')}</span>
        <h1 className="h-xl">
          {t('screens.signIn.heroLine1')}
          <br />
          {t('screens.signIn.heroLine2')} <em>{t('screens.signIn.heroAccent')}</em>
        </h1>
        <p className="signin__body">{t('screens.signIn.body')}</p>
      </div>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void navigate(paths.home, { replace: true })}
      >
        {t('screens.signIn.continue')}
      </button>
      <p className="signin__fine">{t('screens.signIn.fine')}</p>
    </div>
  )
}
