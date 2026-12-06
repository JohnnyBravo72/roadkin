import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { Avatar } from './Avatar'
import { ProfileMessage } from './ProfileMessage'
import { useMyProfile } from './useMyProfile'
import './ProfileCard.css'

/**
 * Settings › Account and profile: the signed-in rider's photo, name, @handle, motorcycle and who
 * sees them, with Edit profile.
 */
export function ProfileCard({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const { state, retry } = useMyProfile(riderId)

  if (state.status === 'loading') {
    return (
      <div className="card profile-card" aria-busy="true">
        <div className="profile-card__who">
          <Avatar />
          <p className="profile-card__status">{t('profile.loading')}</p>
        </div>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="card profile-card">
        <ProfileMessage error={state.error === 'network' ? 'network' : 'loadFailed'} />
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('profile.retry')}
        </button>
      </div>
    )
  }

  const { profile } = state
  const empty = !profile.displayName && !profile.avatarPath && !profile.bikeModel
  return (
    <div className="card profile-card">
      <div className="profile-card__who">
        <Avatar path={profile.avatarPath} />
        <div className="profile-card__text">
          <h2 className="h-m profile-card__name">{profile.displayName ?? t('profile.noName')}</h2>
          <p className="profile-card__handle num">@{profile.handle}</p>
          {profile.bikeModel ? (
            <p className="profile-card__bike">
              <Icon name="moto" />
              {profile.bikeModel}
            </p>
          ) : null}
          <p className="profile-card__seen">
            <Icon name="eye" />
            {profile.profileVisibility === 'public'
              ? t('profile.seenByRiders')
              : t('profile.seenByYou')}
          </p>
        </div>
      </div>
      {empty ? <p className="profile-card__hint">{t('profile.addDetails')}</p> : null}
      <Link to={paths.profile} className="btn btn-ghost profile-card__edit">
        {t('profile.edit')}
      </Link>
    </div>
  )
}
