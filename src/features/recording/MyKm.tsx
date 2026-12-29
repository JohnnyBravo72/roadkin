import { useTranslation } from 'react-i18next'
import { paths } from '../../app/paths'
import { RowLink } from '../../components/screen/RowLink'
import { metresSince } from '../../lib/api/rideHistory'
import { useKept } from '../../lib/kept/useKept'
import { useRecording } from './recordingContext'
import { rideKm } from './recordText'
import './Recording.css'

/** The Ride tab's Progress card (RK-174): the km recorded this month and this season (the year). */
export function MyKm() {
  const { t, i18n } = useTranslation()
  // A ride that has just been saved counts at once.
  const { told } = useRecording()
  const { value: km } = useKept(
    'my-km',
    'visit',
    () => {
      const now = new Date()
      return metresSince(
        new Date(now.getFullYear(), now.getMonth(), 1),
        new Date(now.getFullYear(), 0, 1),
      )
    },
    told,
  )

  return () => {
      current = false
    }
  }, [told])

  return (
    <section className="card card--flush my-km" aria-labelledby="my-km">
      <h2 className="h-m" id="my-km">
        {t('rides.progress')}
      </h2>
      <dl aria-busy={!km}>
        {(['month', 'season'] as const).map((span) => (
          <div key={span}>
            <dt>{t(`rides.${span}`)}</dt>
            <dd className="num">
              {km ? rideKm(km[span], i18n.language) : '–'} <span>km</span>
            </dd>
          </div>
        ))}
      </dl>
      <RowLink to={paths.rideHistory} icon="clock" label={t('rides.title')} />
    </section>
  )
}
