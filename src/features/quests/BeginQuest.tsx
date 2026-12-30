import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths, questCheckinPath } from '../../app/paths'
import { Icon } from '../../components/icons/Icon'
import { useSheet } from '../../components/sheet/sheetContext'
import type { Checkpoint } from '../../lib/api/quests'
import type { LngLat } from '../map/mapStyle'
import { directionsHere } from '../rideOut/directions'
import { FromYou } from './FromYou'
import { inLanguage } from './questText'

/**
 * "Start quest" near the top of a quest's page, before its first check-in (project owner, 30 Dec
 * 2026). A quest starts at its first stop, so the button says so and opens the way there.
 */
export function BeginQuest({
  stop,
  phone,
  mayCheckIn,
}: {
  /** Null while the rider's progress is being read. */
  stop: Checkpoint | null
  phone: LngLat | null
  /** False for a visitor: the way to Sign in instead of the camera. */
  mayCheckIn: boolean
}) {
  const { t, i18n } = useTranslation()
  const sheet = useSheet()
  const name = stop ? inLanguage(stop.name, i18n.language) : ''

  function open(first: Checkpoint) {
    sheet.open(
      <div className="wrap quest-begin-sheet">
        <span className="eyebrow">{t('quests.begin.first')}</span>
        <h2 className="h-m">{name}</h2>
        <p className="screen-text">{t('quests.begin.text')}</p>
        <FromYou phone={phone} place={[first.lng, first.lat]} />
        <a className="btn btn-primary" href={directionsHere([first.lng, first.lat], name)}>
          <Icon name="route" />
          {t('quests.stop.directions')}
        </a>
        {mayCheckIn ? (
          <Link className="btn btn-ghost" replace to={questCheckinPath(first.questId, first.id)}>
            <Icon name="camera" />
            {t('quests.begin.here')}
          </Link>
        ) : (
          <Link className="btn btn-ghost" replace to={paths.signIn}>
            {t('quests.begin.signIn')}
          </Link>
        )}
      </div>,
      { label: t('quests.begin.open') },
    )
  }

  return (
    <div className="quest-begin">
      <button
        type="button"
        className="btn btn-primary"
        disabled={!stop}
        onClick={() => {
          if (stop) open(stop)
        }}
      >
        <Icon name="flag" />
        {t('quests.begin.open')}
      </button>
      <p className="screen-note">{stop ? t('quests.begin.where', { name }) : '\u00a0'}</p>
    </div>
  )
}
