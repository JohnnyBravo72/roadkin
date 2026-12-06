import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { BackButton } from '../components/BackButton'
import { DeleteAccountForm } from '../features/account/DeleteAccountForm'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './DeleteAccountScreen.css'

/** Delete account (Settings › Account and profile › Delete account, RK-027). */
export function DeleteAccountScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('deleteAccount.title'))
  const { status } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.account} />
      </div>
      <header className="delete-head">
        <span className="eyebrow">{t('deleteAccount.eyebrow')}</span>
        <h1 className="h-l">{t('deleteAccount.title')}</h1>
      </header>
      {status === 'signedIn' ? (
        <DeleteAccountForm />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('deleteAccount.signInFirst')} />
      ) : null}
    </div>
  )
}
