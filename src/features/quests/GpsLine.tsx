import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import type { PositionProblem } from '../map/usePhonePosition'
import type { StopPlace } from './checkinPlace'

/**
 * Where the rider stands at a stop, live (D92): "34 m away, GPS ±12 m", a clear green "You're
 * here", or that GPS is still settling. Only the words that change what to do are read out.
 */
export function GpsLine({ place, problem }: { place: StopPlace; problem: PositionProblem | null }) {
  const { t, i18n } = useTranslation()
  const here = place.at === 'here'
  const words =
    problem === 'denied'
      ? t('quests.checkin.gps.denied')
      : here
        ? t('quests.checkin.gps.here')
        : place.at === 'settling'
          ? t(
              place.accuracy === null
                ? 'quests.checkin.gps.finding'
                : 'quests.checkin.gps.settling',
            )
          : null
  let reading: string | null = null
  if (problem !== 'denied' && place.at === 'settling' && place.accuracy !== null) {
    reading = t('quests.checkin.gps.accuracy', {
      accuracy: place.accuracy.toLocaleString(i18n.language),
    })
  } else if (place.at !== 'settling') {
    const { distance, accuracy } = place
    reading =
      distance < 1000
        ? t('quests.checkin.gps.metres', { distance, accuracy })
        : t('quests.checkin.gps.km', {
            distance: Math.round(distance / 1000).toLocaleString(i18n.language),
            accuracy,
          })
  }
  return (
    <div className={here ? 'gps-line is-here' : 'gps-line'}>
      <Icon name={here ? 'check' : 'locate'} />
      <b role="status">{words}</b>
      {reading ? <span className="num">{reading}</span> : null}
    </div>
  )
}
