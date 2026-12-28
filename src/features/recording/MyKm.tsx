import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paths } from '../../app/paths'
import { RowLink } from '../../components/screen/RowLink'
import { metresSince } from '../../lib/api/rideHistory'
import { useRecording } from './recordingContext'
import { rideKm } from './recordText'
import './Recording.css'

/** The Ride tab's Progress card (RK-174): the km recorded this month and this season (the year). */
export function MyKm() {
  const { t, i18n } = useTranslation()
  // A ride that has just been saved counts at once.
  const { told } = useRecording()
  const [km, setKm] = useState<{ month: number; season: number } | null>(null)
  useEffect(() => {
    let current = true
    const now = new Date()
    void metresSince(
      new Date(now.getFullYear(), now.getMonth(), 1),
      new Date(now.getFullYear(), 0, 1),
    ).then((result) => {
      if (current && result.ok) setKm(result.value)
    })
    return () => {
      current = false
    }
  }, [told])

  return (
    <section className="card card--flush my-km" aria-labelledby="my-km">
      <h2 className="h-m" id="my-km">
        {t('rides.progress')}
      </h2>
      <dl aria-busy={km === null}>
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
