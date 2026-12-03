import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { paths } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { BackButton } from '../components/BackButton'
import { useAuth } from '../features/auth/authContext'
import { ProfileForm } from '../features/profile/ProfileForm'
import { ProfileMessage } from '../features/profile/ProfileMessage'
import { useMyProfile } from '../features/profile/useMyProfile'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import './ProfileScreen.css'

/** Edit profile (Garage › Edit profile, RK-024, RK-025, RK-026, RK-032). */
export function ProfileScreen() {
  const { t } = useTranslation()
  useDocumentTitle(t('profile.title'))
  const { status, user } = useAuth()

  return (
    <div className="wrap inner">
      <div className="first-row backbar">
        <BackButton fallback={paths.garage} />
      </div>
      <header className="profile-head">
        <span className="eyebrow">{t('profile.eyebrow')}</span>
        <h1 className="h-l">{t('profile.title')}</h1>
      </header>
      {status === 'signedIn' && user ? (
        <ProfileEditor riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst />
      ) : null}
    </div>
  )
}

function ProfileEditor({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const { state, retry } = useMyProfile(riderId)
  const goBack = useGoBack(paths.garage)

  if (state.status === 'loading') {
    return (
      <p className="profile-note" aria-busy="true">
        {t('profile.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="profile-form__save">
        <ProfileMessage error={state.error === 'network' ? 'network' : 'loadFailed'} />
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('profile.retry')}
        </button>
      </div>
    )
  }
  return <ProfileForm profile={state.profile} onSaved={goBack} />
}

function SignInFirst() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  return (
    <div className="card profile-signin">
      <p className="profile-signin__text">{t('profile.signInFirst')}</p>
      <button type="button" className="btn btn-primary" onClick={() => void navigate(paths.signIn)}>
        {t('auth.account.signIn')}
      </button>
    </div>
  )
}
