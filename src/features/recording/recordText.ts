import type { TFunction } from 'i18next'

/** 12.3, in the rider's language; the unit stands beside it. */
export function rideKm(metres: number, language: string): string {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(metres / 1000)
}

/** 0:05, 1:42: hours and minutes. */
export function hoursMinutes(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000))
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

/** "40 s", "6 min", "1 h 5 min". */
export function howLong(ms: number, t: TFunction): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return t('record.seconds', { seconds })
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return t('record.minutes', { minutes })
  return t('record.hours', { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
}
