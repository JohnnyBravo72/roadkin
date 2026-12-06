import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { InfoRow, RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { AccountCard } from '../features/auth/AccountCard'
import { useAuth } from '../features/auth/authContext'
import { ProfileCard } from '../features/profile/ProfileCard'
import type { AuthUser } from '../lib/api/auth'

/**
 * Settings › Account and profile: the profile (photo, name, @handle) with Edit profile, how the
 * account signs in, Password, signing out, and Delete account at the end.
 */
export function AccountScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen
      title={t('settings.account.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      {status === 'signedIn' && user ? (
        <>
          <ProfileCard riderId={user.id} />
          <RowList>
            <InfoRow label={t('settings.account.login')}>
              <span>{t(loginKey(user))}</span>
              {user.email ? <span className="num">{user.email}</span> : null}
            </InfoRow>
            <RowLink
              to={paths.password}
              label={t('settings.account.password')}
              value={t('settings.account.change')}
            />
          </RowList>
          <AccountCard />
          <RowList>
            <RowLink to={paths.deleteAccount} label={t('auth.account.deleteAccount')} muted />
          </RowList>
        </>
      ) : status === 'signedOut' ? (
        <AccountCard />
      ) : null}
    </SubScreen>
  )
}

/** Email, Google, or both (an email account later joined by Google, or the other way round). */
function loginKey(user: AuthUser) {
  const providers = user.providers ?? []
  const google = providers.includes('google')
  const email = providers.includes('email') || !google
  if (google && email) return 'settings.account.loginBoth' as const
  return google
    ? ('settings.account.loginGoogle' as const)
    : ('settings.account.loginEmail' as const)
}
