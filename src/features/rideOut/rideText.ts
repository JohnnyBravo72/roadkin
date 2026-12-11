import type { TFunction } from 'i18next'
import type { RideOut } from '../../lib/api/rideOuts'
import { localDate } from './rideOutFields'

/** The app's English is British (day before month), which plain 'en' doesn't give. */
const locale = (language: string) => (language === 'en' ? 'en-GB' : language)

/** 10:00, on the 24-hour clock in every language. */
export function rideTime(iso: string, language: string): string {
  return new Intl.DateTimeFormat(locale(language), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso))
}

/** "Today", "Tomorrow", or "Sat 14 Dec" (with the year when it isn't this year). */
export function rideDay(iso: string, t: TFunction, language: string, now = new Date()): string {
  const at = new Date(iso)
  const day = localDate(at)
  const today = localDate(now)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (day === today) return t('rideOut.when.today')
  if (day === localDate(tomorrow)) return t('rideOut.when.tomorrow')
  return new Intl.DateTimeFormat(locale(language), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at)
}

/** When a ride leaves: "Today · 10:00", "Sat 14 Dec · 10:00". */
export function rideWhen(iso: string, t: TFunction, language: string, now = new Date()): string {
  return t('rideOut.when.at', {
    day: rideDay(iso, t, language, now),
    time: rideTime(iso, language),
  })
}

/**
 * When a ride leaves, for a message read later: always the date, never "Today", "Sat 14 Dec ·
 * 10:00" (with the year when it isn't this year).
 */
export function rideDateTime(
  iso: string,
  t: TFunction,
  language: string,
  now = new Date(),
): string {
  const at = new Date(iso)
  const day = new Intl.DateTimeFormat(locale(language), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at)
  return t('rideOut.when.at', { day, time: rideTime(iso, language) })
}

/** The planned end: "Back around 14:00" (short), "Back on Sat 20 Dec" (long), or null. */
export function rideBack(
  ride: Pick<RideOut, 'kind' | 'returnsAt'>,
  t: TFunction,
  language: string,
  now = new Date(),
): string | null {
  if (!ride.returnsAt) return null
  if (ride.kind === 'short') {
    return t('rideOut.when.backAround', { time: rideTime(ride.returnsAt, language) })
  }
  const day = localDate(new Date(ride.returnsAt))
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (day === localDate(now)) return t('rideOut.when.backToday')
  if (day === localDate(tomorrow)) return t('rideOut.when.backTomorrow')
  return t('rideOut.when.backOn', { day: rideDay(ride.returnsAt, t, language, now) })
}
