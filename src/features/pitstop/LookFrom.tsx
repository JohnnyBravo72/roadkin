import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { LookFrom } from './useLookFrom'
import { roundedKm } from '../quests/distance'

/** The line saying what "nearest" is measured from, with Use my location and Choose on the map. */
export function LookFromControl({ look }: { look: LookFrom }) {
  const { t } = useTranslation()
  const note =
    look.source === 'phone'
      ? t('pitstop.near.onPhone')
      : look.source === 'picked'
        ? t('pitstop.near.onPicked')
        : t('pitstop.near.ask')
  return (
    <div className="look-from">
      <p className="screen-note">{note}</p>
      <div className="look-from__actions">
        {look.source !== 'phone' ? (
          <button type="button" className="btn btn-ghost" onClick={look.locate}>
            <Icon name="locate" />
            {t('pitstop.near.use')}
          </button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={look.pick}>
          <Icon name="pin" />
          {t('pitstop.near.pick')}
        </button>
      </div>
      {look.problem && look.source === null ? (
        <p className="screen-note" role="status">
          {t(look.problem === 'denied' ? 'pitstop.near.denied' : 'pitstop.near.failed')}
        </p>
      ) : null}
    </div>
  )
}

/** "12 km", or "Under 1 km", in mono. */
export function Km({ km }: { km: number | null }) {
  const { t } = useTranslation()
  if (km === null) return null
  const whole = roundedKm(km)
  return (
    <span className="num pitstop-km">
      {whole === 0 ? t('pitstop.near.under1') : t('pitstop.near.km', { count: whole })}
    </span>
  )
}
