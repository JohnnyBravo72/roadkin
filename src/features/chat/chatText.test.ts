import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import type { Conversation } from '../../lib/api/chat'
import { dayLabel, lastLine, listTime, newDay } from './chatText'
import { unreadTotal } from './useChat'

// Answers the key and its values, so the test sees what was asked for.
const t = ((key: string, values?: Record<string, unknown>) =>
  values ? `${key} ${JSON.stringify(values)}` : key) as unknown as TFunction

const CHAT: Conversation = {
  id: 'c1',
  kind: 'group',
  groupId: 'g1',
  title: 'Vidzemes vilki',
  photoPath: null,
  last: {
    at: '2026-12-20T09:05:00Z',
    body: 'Rīt 9:00\npie Ulbrokas',
    kind: 'text',
    sender: 'Oskars',
    mine: false,
  },
  myRole: 'member',
  unread: 2,
  muted: false,
  riderId: null,
  canWrite: true,
}

describe('the list row', () => {
  it('names who wrote the last line, on one line', () => {
    expect(lastLine(CHAT, t)).toBe('chat.lastLine {"name":"Oskars","text":"Rīt 9:00 pie Ulbrokas"}')
  })

  it('says "You" for the rider\'s own, and that a message was deleted', () => {
    expect(lastLine({ ...CHAT, last: { ...CHAT.last!, mine: true } }, t)).toContain(
      '"name":"chat.you"',
    )
    expect(lastLine({ ...CHAT, last: { ...CHAT.last!, body: null } }, t)).toBe('chat.deleted')
  })

  it('says a location was shared, never where (M9b, D83)', () => {
    expect(lastLine({ ...CHAT, last: { ...CHAT.last!, kind: 'pin', body: null } }, t)).toBe(
      'chat.lastLine {"name":"Oskars","text":"chat.pin.shared"}',
    )
  })

  it('says a photo was sent (M9b, D83)', () => {
    expect(lastLine({ ...CHAT, last: { ...CHAT.last!, kind: 'photo', body: null } }, t)).toBe(
      'chat.lastLine {"name":"Oskars","text":"chat.photo.shared"}',
    )
  })

  it('has no line in an empty chat', () => {
    expect(lastLine({ ...CHAT, last: null }, t)).toBeNull()
  })

  it('shows the time today, else the day', () => {
    const now = new Date(2026, 11, 20, 18, 0)
    expect(listTime(new Date(2026, 11, 20, 9, 5).toISOString(), 'en', now)).toBe('09:05')
    expect(listTime(new Date(2026, 11, 14, 9, 5).toISOString(), 'en', now)).toBe('14 Dec')
    expect(listTime(new Date(2025, 11, 14, 9, 5).toISOString(), 'en', now)).toBe('14 Dec 2025')
  })

  it("counts unread messages in chats the rider hasn't muted", () => {
    expect(
      unreadTotal([
        CHAT,
        { ...CHAT, id: 'c2', unread: 5, muted: true },
        { ...CHAT, id: 'c3', unread: 1 },
      ]),
    ).toBe(3)
  })
})

describe('days between messages', () => {
  const now = new Date(2026, 11, 20, 18, 0)

  it('says Today, Yesterday, or the day', () => {
    expect(dayLabel(new Date(2026, 11, 20, 9).toISOString(), t, 'en', now)).toBe('chat.today')
    expect(dayLabel(new Date(2026, 11, 19, 23).toISOString(), t, 'en', now)).toBe('chat.yesterday')
    expect(dayLabel(new Date(2026, 11, 14, 9).toISOString(), t, 'en', now)).toBe('Mon 14 Dec')
  })

  it('puts a day before the first message and between days', () => {
    const morning = new Date(2026, 11, 20, 9).toISOString()
    expect(newDay(undefined, morning)).toBe(true)
    expect(newDay(new Date(2026, 11, 20, 8).toISOString(), morning)).toBe(false)
    expect(newDay(new Date(2026, 11, 19, 23).toISOString(), morning)).toBe(true)
  })
})
