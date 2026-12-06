import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { FormMessage } from '../features/auth/fields'
import { SignInFirst } from '../features/auth/SignInFirst'
import { PasswordChangeForm } from '../features/settings/PasswordChangeForm'
import { useOnline } from '../pwa/useOnline'

/** Settings › Account and profile › Password: change it (or set one) by an emailed code. */
export function PasswordScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()
  const online = useOnline()
  const goBack = useGoBack(paths.account)

  return (
    <SubScreen
      title={t('settings.password.title')}
      eyebrow={t('settings.account.title')}
      fallback={paths.account}
    >
      {status === 'signedIn' && user ? (
        user.email ? (
          <PasswordChangeForm
            email={user.email}
            online={online}
            googleOnly={!!user.providers?.length && !user.providers.includes('email')}
            onDone={goBack}
          />
        ) : (
          <FormMessage error="unknown" />
        )
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.password.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}
