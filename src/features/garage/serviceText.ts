import type { TFunction } from 'i18next'
import type { ServiceItem, ServiceRow, ServiceStatus } from '../../lib/api/service'
import { formatNumber } from './bikeText'

/** An item's name: its kind ("Oil"), or the rider's own name for "Other". */
export function serviceName(item: Pick<ServiceItem, 'kind' | 'name'>, t: TFunction): string {
  if (item.kind === 'other' && item.name) return item.name
  return t(`garage.service.kinds.${item.kind}` as never)
}

/** A YYYY-MM-DD day on the phone's calendar (not UTC midnight, which can be the day before). */
export function localDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** "14 May", or "14 May 2027" when it isn't this year. British English, day first. */
export function formatDay(iso: string, language: string, now = new Date()): string {
  const day = localDay(iso)
  const locale = language === 'en' ? 'en-GB' : language
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(day)
}

/**
 * When an item is due, in a few words: "in about 1,200 km · by 14 May", "300 km overdue", "due
 * at 18,000 km" (no odometer reading yet), or "not counted yet" without a last-done date or km.
 */
export function serviceWhen(
  status: ServiceStatus,
  t: TFunction,
  language: string,
  now = new Date(),
): string {
  const parts: string[] = []
  if (status.kmLeft !== null) {
    const km = formatNumber(Math.abs(status.kmLeft), language)
    parts.push(
      status.kmLeft > 0
        ? t('garage.service.inKm', { km })
        : status.kmLeft < 0
          ? t('garage.service.overdueKm', { km })
          : t('garage.service.dueNow'),
    )
  } else if (status.dueKm !== null) {
    parts.push(t('garage.service.atKm', { km: formatNumber(status.dueKm, language) }))
  }
  if (status.daysLeft !== null && status.dueOn) {
    const date = formatDay(status.dueOn, language, now)
    parts.push(
      status.daysLeft > 0
        ? t('garage.service.byDate', { date })
        : t('garage.service.wasDue', { date }),
    )
  }
  return parts.length ? parts.join(' · ') : t('garage.service.notCounted')
}

const DAYS_A_MONTH = 30.44

/** How much of the interval is left, 0 to 1 (the nearer of km and time), for the thin bar. */
export function serviceShare(
  row: Pick<ServiceRow, 'intervalKm' | 'intervalMonths' | 'status'>,
): number | null {
  const shares: number[] = []
  if (row.status.kmLeft !== null && row.intervalKm) {
    shares.push(row.status.kmLeft / row.intervalKm)
  }
  if (row.status.daysLeft !== null && row.intervalMonths) {
    shares.push(row.status.daysLeft / (row.intervalMonths * DAYS_A_MONTH))
  }
  if (!shares.length) return null
  return Math.min(1, Math.max(0, Math.min(...shares)))
}
