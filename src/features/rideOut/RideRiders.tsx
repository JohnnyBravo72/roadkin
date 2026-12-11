import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/toast/toastContext'
import { sendKinRequest } from '../../lib/api/kinRequests'
import type { RideMember, RideOut } from '../../lib/api/rideOuts'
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
}

/**
 * Who rides (RK-147): the leader, then the joined riders the reader may see, each with their bike
 * for this ride where their Privacy › My bikes allows it, and "+N riders" for the rest (decision
 * J). Each row opens the rider's screen (Report and Block are there); riders who aren't friends
 * yet get "Add friend".
 */
export function RideRiders({ ride, members, riderId }: RideRidersProps) {
  const { t } = useTranslation()
  const joined = members.filter((member) => member.status === 'joined')
  const unseen = Math.max(0, ride.riderCount - 1 - joined.length)
  const leaderName = ride.leaderName ?? t('rideOut.card.aRider')

  return (
    <section className="ride-section ride-riders" aria-labelledby="ride-riders-title">
      <h2 className="h-m" id="ride-riders-title">
        {t('rideOut.page.riders')}
      </h2>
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
            detail={member.riderId === riderId ? t('rideOut.page.you') : undefined}
          >
            {member.riderId !== riderId ? (
              <FriendAction
                riderId={member.riderId}
                name={member.displayName ?? t('kin.aRider')}
                isKin={member.isKin}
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
