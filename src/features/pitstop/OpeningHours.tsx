import { useTranslation } from 'react-i18next'
import type { OpeningHours } from '../../lib/api/partners'
import { hoursLines, isAllDay, type OpenState } from './hours'

/** Monday 28 Dec 2026 and the six days after it, for the weekday names in the rider's language. */
const weekday = (index: number, language: string) =>
  new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : language, {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(2026, 11, 28 + index)))

/**
 * A place's week in as few lines as it takes ("Every day 11:00–23:00", "Mon–Fri 10:00–19:00"), or
 * Closed, and its public holidays when it says them.
 */
export function HoursTable({
  days,
  holidays = null,
}: {
  days: OpeningHours
  holidays?: [string, string][] | null
}) {
  const { t, i18n } = useTranslation()
  const times = (pairs: [string, string][]) =>
    pairs.length === 0
      ? t('pitstop.partner.closed')
      : isAllDay(pairs)
        ? t('pitstop.hours.allDay')
        : pairs.map(([open, close]) => `${open}–${close}`).join(', ')
  const rows = hoursLines(days).map(({ from, to, pairs }) => ({
    label:
      from === 0 && to === 6
        ? t('pitstop.hours.everyDay')
        : from === to
          ? weekday(from, i18n.language)
          : `${weekday(from, i18n.language)}–${weekday(to, i18n.language)}`,
    pairs,
  }))
  if (holidays) rows.push({ label: t('pitstop.hours.holidays'), pairs: holidays })
  return (
    <table className="partner-hours">
      <caption className="eyebrow">{t('pitstop.partner.hours')}</caption>
      <tbody>
        {rows.map(({ label, pairs }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td className={pairs.length ? 'num' : 'partner-hours__closed'}>{times(pairs)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "Open now · until 23:00" or "Closed now · opens 11:00"; nothing when its week doesn't tell. */
export function OpenChip({ state }: { state: OpenState | null }) {
  const { t } = useTranslation()
  if (!state) return null
  const text = state.open
    ? state.until
      ? t('pitstop.hours.openUntil', { time: state.until })
      : t('pitstop.hours.openNow')
    : state.opens
      ? t('pitstop.hours.closedOpens', { time: state.opens })
      : t('pitstop.hours.closedNow')
  return <span className={state.open ? 'fact-chip is-open' : 'fact-chip'}>{text}</span>
}
