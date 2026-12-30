import { useTranslation } from 'react-i18next'
import { inNativeApp } from '../../lib/nativeApp'
import { rideTime } from '../rideOut/rideText'
import { howLong } from './recordText'
import { unrecordedMs } from './rideLog'
import './Recording.css'

/** What wasn't recorded, said plainly (D93); `show`: only the last ones. */
export function GapsCard({
  gaps,
  show,
}: {
  gaps: readonly (readonly [from: number, to: number])[]
  show?: number
}) {
  const { t, i18n } = useTranslation()
  if (!gaps.length) return null
  const time = (at: number) => rideTime(new Date(at).toISOString(), i18n.language)
  return (
    <section className="card record-gaps">
      <h2>{t('record.gapsTitle', { time: howLong(unrecordedMs(gaps), t) })}</h2>
      <ul>
        {gaps.slice(show ? -show : 0).map(([from, to]) => (
          <li key={from} className="num">
            {t('record.gapRow', { from: time(from), to: time(to), time: howLong(to - from, t) })}
          </li>
        ))}
      </ul>
      <p>{t(inNativeApp() ? 'record.phone.gapsNote' : 'record.gapsNote')}</p>
    </section>
  )
}
