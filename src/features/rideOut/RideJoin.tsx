import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { leaveRideOut, requestToJoin, type RideOut } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { useMyBikes } from '../garage/useGarage'
import { useLiveNow } from '../live/liveContext'
import { ridingUntil } from '../riding/ridingTimes'
import { rideTime } from './rideText'
import { useWhichBike } from './useWhichBike'
import './RideOut.css'

interface RideJoinProps {
  ride: RideOut
  /** The signed-in rider. */
  riderId: string
  /** Something changed: read the ride again. */
  onChanged: () => void
}

/**
 * Joining a ride (RK-147, decision E, RK-170): the leader's friends join a friends-only ride at
 * once; on other rides a rider asks and the leader decides. "Which bike today?" first when the
 * rider has more than one bike. Then Withdraw or Leave (two taps), until the ride leaves. Full,
 * cancelled and departed rides say so. Nothing for the leader (their view comes in M5 task 4).
 */
export function RideJoin({ ride, riderId, onChanged }: RideJoinProps) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const pickBike = useWhichBike()
  const bikes = useMyBikes(riderId).state
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Whether the ride has left, counted from when the page opened or was last read again.
  const now = useLiveNow()

  if (ride.myRole === 'leader') return null

  const leader = ride.leaderName ?? t('rideOut.card.aRider')
  const departed = Date.parse(ride.departsAt) <= now
  const full = ride.riderCount >= ride.maxRiders
  // Friends on a friends' ride, and a group's members on its rides (only they see them).
  const joinsAtOnce = (ride.visibility === 'kin' && ride.leaderIsKin) || ride.visibility === 'group'
  const disabled = !online || busy
  // "Which bike today?" needs the rider's bikes: until they are here, joining waits.
  const bikesLoading = bikes.status === 'loading'

  async function send(bikeId: string | null) {
    setBusy(true)
    setMessage(null)
    const result = await requestToJoin(ride.id, bikeId)
    setBusy(false)
    if (!result.ok) {
      setMessage(t(`rideOut.errors.${result.error}` as ParseKeys))
      return
    }
    switch (result.value) {
      case 'joined':
        toast(t('rideOut.page.joinedToast'), { icon: 'users' })
        break
      case 'requested':
        toast(t('rideOut.page.requestedToast', { name: leader }), { icon: 'send' })
        break
      case 'full':
        setMessage(t('rideOut.page.fullNow'))
        break
      case 'closed':
      case 'declined':
        setMessage(t('rideOut.page.closed'))
        break
      case 'already':
      case 'own':
        break
    }
    onChanged()
  }

  function join() {
    const list = bikes.status === 'ready' ? bikes.value : []
    if (list.length > 1) pickBike(list, null, (bikeId) => void send(bikeId))
    else void send(null)
  }

  async function leave() {
    // Two taps, like Remove in Friends: the first says what happens.
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    setMessage(null)
    const wasIn = ride.myRole === 'joined'
    const result = await leaveRideOut(ride.id)
    setBusy(false)
    if (!result.ok) {
      setMessage(t(`rideOut.errors.${result.error}` as ParseKeys))
      return
    }
    if (result.value) toast(t(wasIn ? 'rideOut.page.leftToast' : 'rideOut.page.withdrawnToast'))
    onChanged()
  }

  const leaveButton = (label: string, confirm: string) => (
    <button
      type="button"
      className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
      disabled={disabled}
      aria-busy={busy}
      onClick={() => void leave()}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirm : label}
    </button>
  )

  // Riding mode starts by itself at the departure (D63): said once the rider is in.
  const ridingNote = t('riding.joined', {
    from: rideTime(ride.departsAt, i18n.language),
    until: rideTime(ridingUntil(ride.departsAt, ride.returnsAt).toISOString(), i18n.language),
  })

  let body
  if (ride.cancelled) {
    body = <p className="ride-join__state">{t('rideOut.page.cancelled')}</p>
  } else if (ride.myRole === 'joined') {
    body = (
      <>
        <p className="ride-join__state">
          <Icon name="check" />
          {t('rideOut.card.roles.joined')}
        </p>
        {!departed ? <p className="screen-note">{ridingNote}</p> : null}
        {!departed ? leaveButton(t('rideOut.page.leave'), t('rideOut.page.leaveConfirm')) : null}
      </>
    )
  } else if (ride.myRole === 'requested') {
    body = (
      <>
        <p className="ride-join__state">
          <Icon name="send" />
          {t('rideOut.page.requested', { name: leader })}
        </p>
        {!departed
          ? leaveButton(t('rideOut.page.withdraw'), t('rideOut.page.withdrawConfirm'))
          : null}
      </>
    )
  } else if (departed) {
    body = <p className="ride-join__state">{t('rideOut.page.departed')}</p>
  } else if (full) {
    body = <p className="ride-join__state">{t('rideOut.page.full')}</p>
  } else {
    body = (
      <>
        <button
          type="button"
          className="btn btn-primary"
          disabled={disabled || bikesLoading}
          aria-busy={busy || bikesLoading}
          onClick={join}
        >
          <Icon name="users" />
          {joinsAtOnce ? t('rideOut.page.join') : t('rideOut.page.ask')}
        </button>
        <p className="screen-note">
          {joinsAtOnce ? t('rideOut.page.joinNote') : t('rideOut.page.askNote', { name: leader })}
        </p>
      </>
    )
  }

  return (
    <section className="card ride-join" aria-live="polite">
      {body}
      {!online ? <p className="screen-note">{t('rideOut.page.offline')}</p> : null}
      {message ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {message}
        </p>
      ) : null}
    </section>
  )
}
