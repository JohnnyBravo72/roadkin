import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { rideEditPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import { cancelRideOut, type RideOut } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { useLiveNow } from '../live/liveContext'
import { isUpcoming } from './rideTimes'
import './RideOut.css'

interface RideLeadProps {
  ride: RideOut
  /** Something changed: read the ride again. */
  onChanged: () => void
}

/**
 * The leader's own card on their ride (M5 task 4): Edit ride and Cancel ride-out until it leaves.
 * Cancelling asks for a second tap and is final; the riders on it see it as cancelled.
 */
export function RideLead({ ride, onChanged }: RideLeadProps) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [armed, setArmed] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // Whether the ride has left, counted from when the page opened or was last read again.
  const now = useLiveNow()

  if (ride.myRole !== 'leader') return null
  const upcoming = isUpcoming(ride, now)

  async function cancel() {
    // Two taps, like Leave: the first says it again.
    if (!armed) {
      setArmed(true)
      return
    }
    setArmed(false)
    setBusy(true)
    setMessage(null)
    const result = await cancelRideOut(ride.id)
    setBusy(false)
    if (!result.ok) {
      setMessage(
        t(
          result.error === 'closed'
            ? 'rideOut.lead.closed'
            : (`rideOut.errors.${result.error}` as ParseKeys),
        ),
      )
      return
    }
    toast(t('rideOut.lead.cancelledToast'))
    onChanged()
  }

  let body
  if (ride.cancelled) {
    body = <p className="ride-join__state">{t('rideOut.lead.cancelled')}</p>
  } else if (!upcoming) {
    body = <p className="ride-join__state">{t('rideOut.page.departed')}</p>
  } else {
    body = (
      <>
        <p className="ride-join__state">
          <Icon name="helmet" />
          {t('rideOut.lead.youLead')}
        </p>
        <Link className="btn btn-ghost" to={rideEditPath(ride.id)}>
          {t('rideOut.lead.edit')}
        </Link>
        <button
          type="button"
          className={armed ? 'btn btn-ghost is-armed' : 'btn btn-ghost'}
          disabled={!online || busy}
          aria-busy={busy}
          aria-describedby={armed ? 'ride-cancel-what' : undefined}
          onClick={() => void cancel()}
          onBlur={() => setArmed(false)}
        >
          {armed ? t('rideOut.lead.cancelConfirm') : t('rideOut.lead.cancel')}
        </button>
        {armed ? (
          <p className="screen-note" id="ride-cancel-what">
            {t('rideOut.lead.cancelWhat')}
          </p>
        ) : null}
      </>
    )
  }

  return (
    <section className="card ride-join" aria-live="polite">
      {body}
      {!online && upcoming ? <p className="screen-note">{t('rideOut.lead.offline')}</p> : null}
      {message ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {message}
        </p>
      ) : null}
    </section>
  )
}
