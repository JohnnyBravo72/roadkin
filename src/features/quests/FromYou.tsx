import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { LngLat } from '../map/mapStyle'
import type { PositionProblem } from '../map/usePhonePosition'
import { kmBetween, nearMetres } from './distance'

/**
 * Distance from you on the Quest tab (M9 task 4): asks for the phone's position only on a tap
 * (or uses it when location is already allowed). Worked out on the phone; never sent or kept.
 */
export function FromYouControl({
  phone,
  problem,
  locate,
  note,
}: {
  phone: LngLat | null
  problem: PositionProblem | null
  locate: () => void
  /** What is measured: each quest's start, each checkpoint, the next stop, or a library route's start. */
  note: 'list' | 'page' | 'stop' | 'route'
}) {
  const { t } = useTranslation()
  if (phone) return <p className="screen-note">{t('quests.near.onPhone')}</p>
  return (
    <div className="quest-near">
      <p className="screen-note">
        {t(
          note === 'list'
            ? 'quests.near.list'
            : note === 'route'
              ? 'routes.nearStart'
              : note === 'stop'
                ? 'quests.near.stop'
                : 'quests.near.page',
        )}
      </p>
      <button type="button" className="btn btn-ghost" onClick={locate}>
        <Icon name="locate" />
        {t('quests.near.use')}
      </button>
      {problem ? (
        <p className="screen-note" role="status">
          {t(problem === 'denied' ? 'quests.near.denied' : 'quests.near.failed')}
        </p>
      ) : null}
    </div>
  )
}

/** "12 km from you", or "340 m from you". */
export function FromYou({ phone, place }: { phone: LngLat | null; place: LngLat | null }) {
  const { t } = useTranslation()
  if (!phone || !place) return null
  const km = kmBetween(phone, place)
  const metres = nearMetres(km)
  return (
    <span className="quest-from-you num">
      {metres === null
        ? t('quests.near.km', { count: Math.round(km) })
        : t('quests.near.metres', { metres })}
    </span>
  )
}
