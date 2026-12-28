import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { GroupHeading, RowLink, RowList } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { SwitchRow } from '../components/screen/SwitchRow'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useGroupsOpen } from '../features/groups/useGroups'
import { ProfileMessage } from '../features/profile/ProfileMessage'
import { useMyProfile } from '../features/profile/useMyProfile'
import { usePrivacyChoices, type PrivacySetting } from '../features/settings/privacyChoices'
import { saveDirectMessages, type MyProfile } from '../lib/api/profile'
import { useOnline } from '../pwa/useOnline'

const ROWS: { setting: PrivacySetting; to: string }[] = [
  { setting: 'profileVisibility', to: paths.privacyProfile },
  { setting: 'bikesVisibility', to: paths.privacyBikes },
  { setting: 'questProgressVisibility', to: paths.privacyQuests },
  { setting: 'findableBy', to: paths.privacyFind },
]

/**
 * Settings › Privacy: who sees my profile, my bikes (M4) and my quests and badges, who can find
 * me, Direct messages once chat is open to the rider (M7 task 13), and the riders I blocked
 * (M3.3a). My location stays hidden until live location exists (D39).
 */
export function PrivacyScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen
      title={t('settings.privacy.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      {status === 'signedIn' && user ? (
        <PrivacyRows riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.privacy.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function PrivacyRows({ riderId }: { riderId: string }) {
  const { t } = useTranslation()
  const { state, retry } = useMyProfile(riderId)
  const settings = usePrivacyChoices()
  const chatOpen = useGroupsOpen(true)

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('profile.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <>
        <ProfileMessage error={state.error === 'network' ? 'network' : 'loadFailed'} />
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('profile.retry')}
        </button>
      </>
    )
  }

  const current = (setting: PrivacySetting, profile: MyProfile) =>
    settings[setting].choices.find((choice) => choice.value === profile[setting])?.label

  return (
    <>
      <GroupHeading>{t('settings.privacy.whoCanSee')}</GroupHeading>
      <RowList>
        {ROWS.map(({ setting, to }) => (
          <RowLink
            key={setting}
            to={to}
            label={settings[setting].title}
            value={current(setting, state.profile)}
          />
        ))}
      </RowList>
      {chatOpen ? <DirectMessages riderId={riderId} on={state.profile.directMessages} /> : null}
      <RowList>
        <RowLink to={paths.privacyBlocked} icon="lock" label={t('settings.privacy.blocked')} />
      </RowList>
    </>
  )
}

/** Direct messages (RK-247; DESIGN.md, Privacy): on, only friends can write; off, nobody can. */
function DirectMessages({ riderId, on }: { riderId: string; on: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [checked, setChecked] = useState(on)
  const [busy, setBusy] = useState(false)

  async function change(next: boolean) {
    setChecked(next)
    setBusy(true)
    const result = await saveDirectMessages(riderId, next)
    setBusy(false)
    if (result.ok) return
    setChecked(!next)
    toast(t('settings.privacy.directMessagesFailed'), { icon: 'alert' })
  }

  return (
    <>
      <GroupHeading>{t('settings.privacy.messages')}</GroupHeading>
      <div className="card card--flush">
        <SwitchRow
          label={t('settings.privacy.directMessages')}
          hint={t('settings.privacy.directMessagesHint')}
          checked={checked}
          disabled={busy || !online}
          onChange={(next) => void change(next)}
        />
      </div>
    </>
  )
}
