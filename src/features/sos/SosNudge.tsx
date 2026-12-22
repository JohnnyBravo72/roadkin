import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useMyKin } from '../kin/useMyKin'
import { dismissNudge, nudgeDismissed } from './nudgeMemory'
import { activePicks, useSosPicks } from './useSosPicks'

/**
 * "Choose who gets your SOS" (M6 task 6, asked for by the project owner on 22 Dec 2026): one tap
 * to Who receives my SOS, for a rider who has a friend but picked nobody. On Home, so it comes as
 * soon as they have their first friend, and on the Ride tab once a ride starts. "Not now" keeps
 * it away for 30 days, on this phone. For signed-in riders only.
 */
export function SosNudge() {
  const { t } = useTranslation()
  const { state: kin } = useMyKin()
  const { state: picks } = useSosPicks()
  const [hidden, setHidden] = useState(() => nudgeDismissed())

  if (hidden || kin.status !== 'ready' || picks.status !== 'ready') return null
  if (kin.kin.length === 0 || activePicks(picks.picks).length > 0) return null

  return (
    <section className="card kin-card sos-nudge" aria-labelledby="sos-nudge">
      <h2 className="h-m sos-nudge__title" id="sos-nudge">
        <Icon name="sos" />
        {t('sosNudge.title')}
      </h2>
      <p className="kin-note">{t('sosNudge.text')}</p>
      <Link to={paths.sosFriends} className="btn btn-primary">
        {t('sosNudge.choose')}
      </Link>
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          dismissNudge()
          setHidden(true)
        }}
      >
        {t('sosNudge.later')}
      </button>
    </section>
  )
}
