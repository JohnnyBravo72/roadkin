import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { sendKinRequest } from '../../lib/api/kinRequests'
import { removeRider, type RideMember, type RideOut } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { RiderRow } from '../kin/RiderRow'
import { useLongDate } from '../kin/useLongDate'
import '../../screens/KinScreen.css'
import './RideOut.css'

interface RideRidersProps {
  ride: RideOut
  /** The member rows the reader may see (ride_out_members). */
  members: readonly RideMember[]
  /** The signed-in rider. */
  riderId: string
  /** The leader took a rider off: read the ride again. */
  onChanged?: () => void
}

/**
 * Who rides (RK-147): the leader, then the joined riders the reader may see, each with their bike
 * for this ride where their Privacy › My bikes allows it, and "+N riders" for the rest (decision
 * J). Each row opens the rider's screen (Report and Block are there); riders who aren't friends
 * yet get "Add friend". The leader also sees, after a change of time or meeting point, who has
 * tapped "Got it" (RK-100), and can take a rider off the ride (two taps).
 */
export function RideRiders({ ride, members, riderId, onChanged }: RideRidersProps) {
  const { t } = useTranslation()
  const joined = members.filter((member) => member.status === 'joined')
  const unseen = Math.max(0, ride.riderCount - 1 - joined.length)
  const leaderName = ride.leaderName ?? t('rideOut.card.aRider')
  const leads = ride.myRole === 'leader'
  // Who has seen the latest change, for the leader only: everyone else sees the ride as it is.
  const showSeen = leads && !ride.cancelled && ride.planChangedAt !== null && joined.length > 0
  const seen = joined.filter((member) => member.planConfirmedAt !== null).length

  return (
    <section className="ride-section ride-riders" aria-labelledby="ride-riders-title">
      <h2 className="h-m" id="ride-riders-title">
        {t('rideOut.page.riders')}
      </h2>
      {showSeen ? (
        <p className="screen-note">{t('rideOut.plan.seenCount', { count: joined.length, seen })}</p>
      ) : null}
      <ul className="kin-list__items">
        <RiderRow
          rider={{
            id: ride.leaderId,
            displayName: ride.leaderName,
            avatarPath: ride.leaderAvatarPath,
            bikeModel: ride.leaderBike,
          }}
          detail={
            ride.leaderId === riderId ? t('rideOut.card.roles.leader') : t('rideOut.page.leads')
          }
        >
          {ride.leaderId !== riderId ? (
            <FriendAction riderId={ride.leaderId} name={leaderName} isKin={ride.leaderIsKin} />
          ) : null}
        </RiderRow>
        {joined.map((member) => (
          <RiderRow
            key={member.riderId}
            rider={{
              id: member.riderId,
              displayName: member.displayName,
              avatarPath: member.avatarPath,
              bikeModel: member.bike,
            }}
            detail={
              member.riderId === riderId ? (
                t('rideOut.page.you')
              ) : showSeen ? (
                <SeenChange seen={member.planConfirmedAt !== null} />
              ) : undefined
            }
          >
            {member.riderId !== riderId ? (
              <FriendAction
                riderId={member.riderId}
                name={member.displayName ?? t('kin.aRider')}
                isKin={member.isKin}
              />
            ) : null}
            {leads ? (
              <RemoveRider
                rideId={ride.id}
                riderId={member.riderId}
                name={member.displayName ?? t('kin.aRider')}
                onRemoved={() => onChanged?.()}
              />
            ) : null}
          </RiderRow>
        ))}
      </ul>
      {unseen > 0 ? (
        <p className="screen-note">{t('rideOut.page.moreRiders', { count: unseen })}</p>
      ) : null}
    </section>
  )
}

/** Whether a joined rider has tapped "Got it" since the latest change (the leader's view). */
function SeenChange({ seen }: { seen: boolean }) {
  const { t } = useTranslation()
  return (
    <span className={seen ? 'ride-seen ride-seen--yes' : 'ride-seen'}>
      <Icon name={seen ? 'check' : 'clock'} />
      {seen ? t('rideOut.plan.seen') : t('rideOut.plan.notSeen')}
    </span>
  )
}

/**
 * The leader takes a rider off the ride (safety: rides for riders nearby or everyone bring
 * strangers). Two taps; the rider loses the meeting point at once and can't ask again.
 */
function RemoveRider({
  rideId,
  riderId,
  name,
  onRemoved,
}: {
  rideId: string
  riderId: string
  name: string
  onRemoved: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function remove() {
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    setMessage(null)
    const result = await removeRider(rideId, riderId)
    setBusy(false)
    if (!result.ok) {
      setMessage(t(`rideOut.errors.${result.error}` as ParseKeys))
      return
    }
    if (result.value) toast(t('rideOut.riders.removedToast', { name }))
    onRemoved()
  }

  return (
    <>
      <button
        type="button"
        className={armed ? 'link-btn kin-row__remove is-armed' : 'link-btn kin-row__remove'}
        disabled={!online || busy}
        aria-label={
          armed ? t('rideOut.riders.removeConfirm') : t('rideOut.riders.removeLabel', { name })
        }
        aria-describedby={armed ? `${riderId}-remove-what` : undefined}
        onClick={() => void remove()}
        onBlur={() => setArmed(false)}
      >
        {armed ? t('rideOut.riders.removeConfirm') : t('rideOut.riders.remove')}
      </button>
      {armed ? (
        <p className="kin-note" id={`${riderId}-remove-what`}>
          {t('rideOut.riders.removeWhat', { name })}
        </p>
      ) : null}
      {message ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {message}
        </p>
      ) : null}
    </>
  )
}

type FriendState = 'idle' | 'busy' | 'requested' | 'friends'

/** "Add friend" for a rider on the ride: one tap sends a request, with its usual rules. */
function FriendAction({ riderId, name, isKin }: { riderId: string; name: string; isKin: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const longDate = useLongDate()
  const [state, setState] = useState<FriendState>(isKin ? 'friends' : 'idle')

  async function add() {
    setState('busy')
    const sent = await sendKinRequest(riderId)
    if (!sent.ok) {
      setState('idle')
      toast(t(sent.error === 'network' ? 'rideOut.errors.network' : 'rideOut.errors.unknown'), {
        icon: 'alert',
      })
      return
    }
    switch (sent.value.result) {
      case 'requested':
        setState('requested')
        toast(t('kin.rider.sent', { name }), { icon: 'send' })
        break
      case 'alreadyRequested':
        setState('requested')
        break
      case 'kin':
      case 'alreadyKin':
        setState('friends')
        toast(t('kin.accept.accepted', { name }), { icon: 'users' })
        break
      case 'wait':
        setState('idle')
        toast(t('kin.rider.wait', { name, date: longDate(sent.value.askAgainAt) }), {
          icon: 'info',
        })
        break
      case 'dailyLimit':
        setState('idle')
        toast(t('kin.rider.dailyLimit'), { icon: 'info' })
        break
      case 'unavailable':
        setState('idle')
        toast(t('kin.rider.unavailableNow', { name }), { icon: 'info' })
        break
    }
  }

  if (state === 'friends') return <span className="ride-tag">{t('rideOut.page.friend')}</span>
  if (state === 'requested') return <span className="ride-tag">{t('kin.rider.requested')}</span>
  return (
    <button
      type="button"
      className="btn btn-ghost ride-inline-btn"
      aria-label={t('rideOut.page.addFriendLabel', { name })}
      aria-busy={state === 'busy'}
      disabled={!online || state === 'busy'}
      onClick={() => void add()}
    >
      {t('kin.rider.add')}
    </button>
  )
}
