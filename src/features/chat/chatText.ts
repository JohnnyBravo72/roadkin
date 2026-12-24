import type { TFunction } from 'i18next'
import type { Conversation } from '../../lib/api/chat'
import { localDate } from '../rideOut/rideOutFields'
import { rideTime } from '../rideOut/rideText'

/** The app's English is British (day before month), which plain 'en' doesn't give. */
const locale = (language: string) => (language === 'en' ? 'en-GB' : language)

/** A message's time: 18:05, on the 24-hour clock in every language. */
export function messageTime(iso: string, language: string): string {
  return rideTime(iso, language)
}

/** A day between messages: "Today", "Yesterday", or "Sat 14 Dec" (with the year when not this one). */
export function dayLabel(iso: string, t: TFunction, language: string, now = new Date()): string {
  const at = new Date(iso)
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (localDate(at) === localDate(now)) return t('chat.today')
  if (localDate(at) === localDate(yesterday)) return t('chat.yesterday')
  return new Intl.DateTimeFormat(locale(language), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at)
}

/** In the list: the time today, else the day ("14 Dec", with the year when not this one). */
export function listTime(iso: string, language: string, now = new Date()): string {
  const at = new Date(iso)
  if (localDate(at) === localDate(now)) return rideTime(iso, language)
  return new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(at)
}

/** Whether two messages fall on different days, so a day goes between them. */
export function newDay(before: string | undefined, at: string): boolean {
  return before === undefined || localDate(new Date(before)) !== localDate(new Date(at))
}

/**
 * The list row's last line: "You: …", "Anna: …", "Anna: Location shared", "Message deleted", or
 * null in an empty chat.
 */
export function lastLine(chat: Conversation, t: TFunction): string | null {
  if (!chat.last) return null
  if (chat.last.kind === 'text' && chat.last.body === null) return t('chat.deleted')
  const name = chat.last.mine ? t('chat.you') : (chat.last.sender ?? '')
  // One line in the list: line breaks become spaces.
  const text =
    chat.last.kind === 'pin'
      ? t('chat.pin.shared')
      : chat.last.kind === 'photo'
        ? t('chat.photo.shared')
        : (chat.last.body ?? '').replace(/\s+/g, ' ')
  return name ? t('chat.lastLine', { name, text }) : text
}
