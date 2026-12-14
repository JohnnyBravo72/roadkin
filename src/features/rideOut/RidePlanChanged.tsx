import type { ParseKeys } from 'i18next'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { confirmPlan, type RideOut } from '../../lib/api/rideOuts'
import { useOnline } from '../../pwa/useOnline'
import { planChangedForMe } from './rideTimes'
import './RideOut.css'

interface RidePlanChangedProps {
  ride: RideOut
  /** "Got it" was saved: read the ride again. */
  onConfirmed: () => void
}

/**
 * "Plan changed" (RK-100): the leader changed the time or moved the meeting point since this
 * rider joined or last tapped "Got it". It stays until they tap it; the leader sees who has.
 */
export function RidePlanChanged({ ride, onConfirmed }: RidePlanChangedProps) {
  const { t } = useTranslation()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (!planChangedForMe(ride)) return null
  const leader = ride.leaderName ?? t('rideOut.card.aRider')

  async function gotIt() {
    setBusy(true)
    setMessage(null)
    const result = await confirmPlan(ride.id)
    setBusy(false)
    if (!result.ok) {
      setMessage(t(`rideOut.errors.${result.error}` as ParseKeys))
      return
    }
    onConfirmed()
  }

  return (
    <section className="card ride-changed" aria-labelledby="ride-changed-title">
      <h2 className="ride-changed__title" id="ride-changed-title">
        <Icon name="alert" />
        {t('rideOut.plan.changed')}
      </h2>
      <p>{t('rideOut.plan.changedText', { name: leader })}</p>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!online || busy}
        aria-busy={busy}
        onClick={() => void gotIt()}
      >
        <Icon name="check" />
        {t('rideOut.plan.gotIt')}
      </button>
      {message ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {message}
        </p>
      ) : null}
    </section>
  )
}
