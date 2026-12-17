import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { answerRequest, type RideMember, type RideOut } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { RiderRow } from '../kin/RiderRow'
import { useLiveNow } from '../live/liveContext'
import { isUpcoming } from './rideTimes'
import '../../screens/KinScreen.css'
import './RideOut.css'

interface RideRequestsProps {
  ride: RideOut
  /** The member rows the leader sees: every rider who asked. */
  members: readonly RideMember[]
  /** A request was answered: read the ride again. */
  onAnswered: () => void
}

/**
 * Riders asking to join the leader's ride (M5 task 4, RK-147), oldest first, each with Accept and
 * Decline, until the ride leaves. A rider accepted sees the meeting point at once; one declined
 * can't open the ride any more and can't ask again (D74), so Decline takes two taps (D76), unlike
 * in Friends › Requests, where a rider can ask again. With no
 * place left, Accept waits until the group is made bigger (Edit ride).
 */
export function RideRequests({ ride, members, onAnswered }: RideRequestsProps) {
  const { t } = useTranslation()
  // Whether the ride has left, counted from when the page opened or was last read again.
  const now = useLiveNow()
  const requests = members.filter((member) => member.status === 'requested')
  if (ride.myRole !== 'leader' || !isUpcoming(ride, now) || requests.length === 0) return null
  const full = ride.riderCount >= ride.maxRiders

  return (
    <section className="ride-section ride-requests" aria-labelledby="ride-requests-title">
      <h2 className="h-m" id="ride-requests-title">
        {t('rideOut.requests.title', { count: requests.length })}
      </h2>
      {full ? <p className="screen-note">{t('rideOut.requests.full')}</p> : null}
      <ul className="kin-list__items">
        {requests.map((member) => (
          <RequestRow
            key={member.riderId}
            rideId={ride.id}
            member={member}
            full={full}
            onAnswered={onAnswered}
          />
        ))}
      </ul>
    </section>
  )
}

function RequestRow({
  rideId,
  member,
  full,
  onAnswered,
}: {
  rideId: string
  member: RideMember
  full: boolean
  onAnswered: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const name = member.displayName ?? t('kin.aRider')

  async function answer(accept: boolean) {
    setArmed(false)
    setBusy(true)
    setMessage(null)
    const result = await answerRequest(rideId, member.riderId, accept)
    setBusy(false)
    if (!result.ok) {
      setMessage(t(`rideOut.errors.${result.error}` as ParseKeys))
      return
    }
    switch (result.value) {
      case 'joined':
        toast(t('rideOut.requests.acceptedToast', { name }), { icon: 'users' })
        break
      case 'declined':
        toast(t('rideOut.requests.declinedToast', { name }), { icon: 'check' })
        break
      case 'full':
        // The last place went meanwhile: the request stays.
        toast(t('rideOut.requests.fullNow'), { icon: 'info' })
        break
      case 'notPending':
        toast(t('rideOut.requests.notPending', { name }), { icon: 'info' })
        break
      case 'closed':
        toast(t('rideOut.lead.closed'), { icon: 'info' })
        break
    }
    onAnswered()
  }

  return (
    <RiderRow
      rider={{
        id: member.riderId,
        displayName: member.displayName,
        avatarPath: member.avatarPath,
        bikeModel: member.bike,
      }}
    >
      <button
        type="button"
        className="btn btn-primary"
        disabled={!online || busy || full}
        aria-label={t('rideOut.requests.acceptLabel', { name })}
        onClick={() => void answer(true)}
      >
        {t('rideOut.requests.accept')}
      </button>
      <button
        type="button"
        className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
        disabled={!online || busy}
        aria-label={
          armed
            ? t('rideOut.requests.declineConfirm')
            : t('rideOut.requests.declineLabel', { name })
        }
        aria-describedby={armed ? `${member.riderId}-decline-what` : undefined}
        onClick={() => {
          if (armed) void answer(false)
          else setArmed(true)
        }}
        onBlur={() => setArmed(false)}
      >
        {armed ? t('rideOut.requests.declineConfirm') : t('rideOut.requests.decline')}
      </button>
      {armed ? (
        <p className="kin-note" id={`${member.riderId}-decline-what`}>
          {t('rideOut.requests.declineWhat', { name })}
        </p>
      ) : null}
      {message ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {message}
        </p>
      ) : null}
    </RiderRow>
  )
}
