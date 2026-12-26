import { useTranslation } from 'react-i18next'
import { DAYS, type OpeningHours } from '../../lib/api/partners'

/** Monday 28 Dec 2026 and the six days after it, for the weekday names in the rider's language. */
const weekday = (index: number, language: string) =>
  new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 11, 28 + index)))

/** A partner place's week, Monday first: its open–close pairs, or Closed (a day left out). */
export function PartnerHours({ hours }: { hours: OpeningHours }) {
  const { t, i18n } = useTranslation()
  return (
    <table className="partner-hours">
      <caption className="eyebrow">{t('pitstop.partner.hours')}</caption>
      <tbody>
        {DAYS.map((day, index) => {
          const pairs = hours[day] ?? []
          return (
            <tr key={day}>
              <th scope="row">{weekday(index, i18n.language)}</th>
              <td className={pairs.length ? 'num' : 'partner-hours__closed'}>
                {pairs.length
                  ? pairs.map(([open, close]) => `${open}–${close}`).join(', ')
                  : t('pitstop.partner.closed')}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
