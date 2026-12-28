import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { questCheckinPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import type { Checkpoint } from '../../lib/api/quests'
import type { LngLat } from '../map/mapStyle'
import { directionsHere } from '../rideOut/directions'
import { FromYou } from './FromYou'
import { inLanguage } from './questText'

/**
 * The next stop of a quest (D90): the only one shown under the map. `arrive`: the rider comes
 * from a check-in, so the screen moves to this card.
 */
export function NextStop({
  stop,
  number,
  total,
  phone,
  mayCheckIn,
  arrive,
}: {
  stop: Checkpoint
  number: number
  total: number
  phone: LngLat | null
  mayCheckIn: boolean
  arrive: boolean
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const card = useRef<HTMLElement>(null)
  const name = inLanguage(stop.name, lang)
  const hint = inLanguage(stop.hint, lang)

  useEffect(() => {
    if (!arrive) return
    card.current?.scrollIntoView({ block: 'center' })
    card.current?.focus({ preventScroll: true })
  }, [arrive])

  return (
    <section
      ref={card}
      className="card quest-next"
      aria-labelledby="quest-next-name"
      aria-live="polite"
      tabIndex={-1}
    >
      <span className="eyebrow">{t('quests.stop.of', { number, total })}</span>
      <h2 className="h-m" id="quest-next-name">
        {name}
      </h2>
      <p className="quest-next__rule">
        <Icon name="camera" /> {inLanguage(stop.photoRule, lang)}
      </p>
      {hint ? <p className="profile-note">{hint}</p> : null}
      {/* It changes as the rider moves: not read out each time. */}
      <span className="quest-next__away" aria-live="off">
        <FromYou phone={phone} place={[stop.lng, stop.lat]} />
      </span>
      <a className="btn btn-ghost" href={directionsHere([stop.lng, stop.lat], name)}>
        <Icon name="route" />
        {t('quests.stop.directions')}
      </a>
      {mayCheckIn ? (
        <Link className="btn btn-primary" to={questCheckinPath(stop.questId, stop.id)}>
          <Icon name="camera" />
          {t('quests.checkin.shoot')}
        </Link>
      ) : null}
    </section>
  )
}
