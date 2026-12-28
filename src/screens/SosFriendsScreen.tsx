import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { GroupHeading } from '../components/screen/RowLink'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { RiderRow } from '../features/kin/RiderRow'
import { useMyKin } from '../features/kin/useMyKin'
import { useSosPicks } from '../features/sos/useSosPicks'
import type { Kin } from '../lib/api/kin'
import { addSosFriend, removeSosFriend } from '../lib/api/sos'
import { useOnline } from '../pwa/useOnline'
import './KinScreen.css'

const MAX_PICKS = 20

/**
 * Settings › SOS and emergency › Who receives my SOS (M6 task 6, RK-210; the project owner's rule
 * 2 of 22 Dec 2026): the friends the rider picked, and the other friends to pick from. Each friend
 * picked is told and may say no; one who did stays on the list, and only they can change it.
 */
export function SosFriendsScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()

  return (
    <SubScreen title={t('sosFriends.title')} eyebrow={t('settings.sos.title')} fallback={paths.sos}>
      {status === 'signedIn' ? (
        <SosFriends />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('settings.sos.signInFirst')} />
      ) : null}
    </SubScreen>
  )
}

function SosFriends() {
  const { t } = useTranslation()
  const { state: kin, reload: reloadKin } = useMyKin()
  const { state: picks, reload } = useSosPicks()

  if (kin.status === 'loading' || picks.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('sosFriends.loading')}
      </p>
    )
  }
  if (kin.status === 'error' || picks.status === 'error') {
    return (
      <>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('sosFriends.failed')}
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            reloadKin()
            reload()
          }}
        >
          {t('sosFriends.retry')}
        </button>
      </>
    )
  }

  const friends = new Map(kin.kin.map((friend) => [friend.id, friend]))
  const picked = picks.picks.filter((pick) => friends.has(pick.friendId))
  const pickedIds = new Set(picked.map((pick) => pick.friendId))
  const others = kin.kin.filter((friend) => !pickedIds.has(friend.id))
  const full = picks.picks.length >= MAX_PICKS

  return (
    <>
      <p className="screen-note">{t('sosFriends.intro')}</p>
      <GroupHeading>{t('sosFriends.picked', { count: picked.length })}</GroupHeading>
      {picked.length === 0 ? (
        <p className="screen-text">{t('sosFriends.nonePicked')}</p>
      ) : (
        <ul className="kin-list__items">
          {picked.map((pick) => {
            const friend = friends.get(pick.friendId) as Kin
            return (
              <RiderRow
                key={pick.friendId}
                rider={friend}
                detail={pick.optedOut ? t('sosFriends.saidNo') : null}
              >
                {pick.optedOut ? null : <RemoveButton friend={friend} onDone={reload} />}
              </RiderRow>
            )
          })}
        </ul>
      )}
      <GroupHeading>{t('sosFriends.others')}</GroupHeading>
      {kin.kin.length === 0 ? (
        <>
          <p className="screen-text">{t('sosFriends.noFriends')}</p>
          <Link to={paths.kin} className="btn btn-ghost">
            {t('sosFriends.toFriends')}
          </Link>
        </>
      ) : others.length === 0 ? (
        <p className="screen-text">{t('sosFriends.allPicked')}</p>
      ) : (
        <>
          {full ? (
            <p className="screen-note">{t('sosFriends.full', { count: MAX_PICKS })}</p>
          ) : null}
          <ul className="kin-list__items">
            {others.map((friend) => (
              <RiderRow key={friend.id} rider={friend}>
                <AddButton friend={friend} disabled={full} onDone={reload} />
              </RiderRow>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

function AddButton({
  friend,
  disabled,
  onDone,
}: {
  friend: Kin
  disabled: boolean
  onDone: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const name = friend.displayName ?? t('kin.aRider')

  async function add() {
    setBusy(true)
    const result = await addSosFriend(friend.id)
    setBusy(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    const icon = result.value === 'added' || result.value === 'already' ? 'check' : 'info'
    if (result.value === 'limit') toast(t('sosFriends.limit', { count: MAX_PICKS }), { icon })
    else if (result.value === 'optedOut') toast(t('sosFriends.optedOut', { name }), { icon })
    else if (result.value === 'notFound') toast(t('sosFriends.notFound', { name }), { icon })
    else toast(t('sosFriends.added', { name }), { icon })
    onDone()
  }

  return (
    <button
      type="button"
      className="btn btn-primary"
      disabled={disabled || busy || !online}
      aria-label={t('sosFriends.addLabel', { name })}
      onClick={() => void add()}
    >
      {t('sosFriends.add')}
    </button>
  )
}

/** Takes a friend off the list, with a second tap. */
function RemoveButton({ friend, onDone }: { friend: Kin; onDone: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = friend.displayName ?? t('kin.aRider')

  async function remove() {
    if (!armed) return setArmed(true)
    setBusy(true)
    const result = await removeSosFriend(friend.id)
    setBusy(false)
    setArmed(false)
    if (!result.ok) return toast(t(`kin.errors.${result.error}`), { icon: 'alert' })
    toast(t('sosFriends.removed', { name }), { icon: 'check' })
    onDone()
  }

  return (
    <button
      type="button"
      className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
      disabled={busy || !online}
      aria-label={armed ? undefined : t('sosFriends.removeLabel', { name })}
      onClick={() => void remove()}
      onBlur={() => setArmed(false)}
    >
      {t(armed ? 'sosFriends.removeConfirm' : 'sosFriends.remove')}
    </button>
  )
}
