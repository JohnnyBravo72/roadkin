import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../app/paths'
import { GroupHeading } from '../components/screen/RowLink'
import { SwitchRow } from '../components/screen/SwitchRow'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { useGroupsOpen } from '../features/groups/useGroups'
import {
  currentSubscription,
  endPushOnThisPhone,
  phonePush,
  rememberPushFor,
  startPushOnThisPhone,
  type PhonePush,
} from '../features/push/thisPhone'
import {
  pushChoices,
  removePushSubscription,
  savePushChoices,
  savePushSubscription,
  type PushChoices,
} from '../lib/api/push'
import { useOnline } from '../pwa/useOnline'
import '../features/rideOut/RideOut.css'

/** Settings › Notifications (RK-122, RK-206): this phone on or off, and which kinds are pushed. */
export function NotificationsScreen() {
  const { t } = useTranslation()
  const { status, user } = useAuth()

  return (
    <SubScreen
      title={t('settings.notifications.title')}
      eyebrow={t('settings.title')}
      fallback={paths.settings}
    >
      {status === 'signedIn' && user ? (
        <Choices riderId={user.id} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.notifications.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function Choices({ riderId }: { riderId: string }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [phone, setPhone] = useState<PhonePush | null>(null)
  const [choices, setChoices] = useState<PushChoices | null>(null)
  // Groups gets its switch once groups are open to the rider (the tester list until the beta).
  const groupsOpen = useGroupsOpen(true) === true
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    const look = () => void phonePush().then((state) => current && setPhone(state))
    look()
    void pushChoices().then((result) => {
      if (current && result.ok) setChoices(result.value)
    })
    // Back from the phone's settings, where the rider may have allowed them.
    document.addEventListener('visibilitychange', look)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', look)
    }
  }, [])

  const say = (ok: boolean) =>
    toast(t(ok ? 'settings.notifications.saved' : 'settings.notifications.failed'), {
      icon: ok ? 'check' : 'alert',
    })

  async function turnPhone(on: boolean) {
    setBusy(true)
    try {
      if (on) {
        const subscription = await startPushOnThisPhone()
        // They said no to the phone's question: the switch stays off, or shows how to allow it.
        if (subscription) {
          const saved = await savePushSubscription(subscription, i18n.language)
          if (saved) rememberPushFor(riderId)
          else await endPushOnThisPhone()
          say(saved)
        }
      } else {
        const subscription = await currentSubscription()
        await endPushOnThisPhone()
        if (subscription) await removePushSubscription(subscription.endpoint)
        say(true)
      }
    } catch {
      say(false)
    }
    setPhone(await phonePush())
    setBusy(false)
  }

  async function choose(next: PushChoices) {
    const before = choices
    setChoices(next)
    setBusy(true)
    const result = await savePushChoices(riderId, next)
    setBusy(false)
    if (!result.ok) setChoices(before)
    say(result.ok)
  }

  const why =
    phone === 'app' || phone === 'denied' || phone === 'install' || phone === 'unsupported'
      ? t(`settings.notifications.${phone}`)
      : null

  return (
    <>
      {phone !== null && phone !== 'unavailable' ? (
        <>
          <GroupHeading>{t('settings.notifications.phone')}</GroupHeading>
          <div className="card card--flush">
            <SwitchRow
              label={t('settings.notifications.onPhone')}
              hint={why ?? t('settings.notifications.onPhoneHint')}
              checked={phone === 'on'}
              disabled={busy || !online || why !== null}
              onChange={(on) => void turnPhone(on)}
            />
          </div>
        </>
      ) : null}
      {choices ? (
        <>
          <GroupHeading>{t('settings.notifications.social')}</GroupHeading>
          <div className="card card--flush row-list">
            <SwitchRow
              label={t('settings.notifications.friends')}
              hint={t('settings.notifications.friendsHint')}
              checked={choices.friends}
              disabled={busy || !online}
              onChange={(friends) => void choose({ ...choices, friends })}
            />
            <SwitchRow
              label={t('settings.notifications.rideOuts')}
              hint={t('settings.notifications.rideOutsHint')}
              checked={choices.rideOuts}
              disabled={busy || !online}
              onChange={(rideOuts) => void choose({ ...choices, rideOuts })}
            />
            {groupsOpen ? (
              <SwitchRow
                label={t('settings.notifications.groups')}
                hint={t('settings.notifications.groupsHint')}
                checked={choices.groups}
                disabled={busy || !online}
                onChange={(groups) => void choose({ ...choices, groups })}
              />
            ) : null}
          </div>
          <GroupHeading>{t('settings.notifications.garageHeading')}</GroupHeading>
          <div className="card card--flush">
            <SwitchRow
              label={t('settings.notifications.garage')}
              hint={t('settings.notifications.garageHint')}
              checked={choices.garage}
              disabled={busy || !online}
              onChange={(garage) => void choose({ ...choices, garage })}
            />
          </div>
          <GroupHeading>{t('settings.notifications.whileRiding')}</GroupHeading>
          <div className="card card--flush">
            <SwitchRow
              label={t('settings.notifications.onlySafety')}
              hint={t('settings.notifications.onlySafetyHint')}
              checked={choices.onlySafetyWhileRiding}
              disabled={busy || !online}
              onChange={(onlySafetyWhileRiding) =>
                void choose({ ...choices, onlySafetyWhileRiding })
              }
            />
          </div>
        </>
      ) : null}
      <p className="screen-note">
        {t(online ? 'settings.notifications.inboxNote' : 'settings.notifications.offline')}
      </p>
    </>
  )
}
