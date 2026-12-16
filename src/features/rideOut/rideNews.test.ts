import { describe, expect, it } from 'vitest'
import type { RideState } from '../../lib/api/rideStates'
import i18n from '../../i18n'
import { knownRidesOf, rideNews, rideNewsToast } from './rideNews'

const NOW = Date.parse('2026-12-16T12:00:00Z')
const TOMORROW = '2026-12-17T10:00:00Z'

const state = (extra: Partial<RideState> = {}): RideState => ({
  id: 'sigulda',
  standing: 'joined',
  destination: 'Sigulda',
  departsAt: TOMORROW,
  cancelled: false,
  planChangedAt: null,
  asking: [],
  joined: [],
  declined: [],
  ...extra,
})
/** What the database says once the rider can't see the ride: the same after a block. */
const gone = (standing: 'declined' | 'left'): RideState =>
  state({ standing, destination: null, departsAt: null })
const leads = (extra: Partial<RideState> = {}) => state({ standing: 'leader', ...extra })

/** The news, as "kind destination", between two answers of the database. */
const between = (before: RideState[], after: RideState[], now = NOW) =>
  rideNews(knownRidesOf(before), after, now).map((item) => `${item.kind} ${item.destination}`)

describe("on someone else's ride", () => {
  it('tells an asking rider that they were accepted, and not that they were declined', () => {
    const asked = [state({ standing: 'requested' })]
    expect(between(asked, [state()])).toEqual(['accepted Sigulda'])
    expect(between(asked, [gone('declined')])).toEqual([])
  })

  it('tells a joined rider that they were removed, by the name the phone kept', () => {
    expect(between([state()], [gone('declined')])).toEqual(['removed Sigulda'])
  })

  it('tells joined riders of a new time or meeting point once, asking riders not', () => {
    const changed = { planChangedAt: '2026-12-16T11:00:00Z' }
    expect(between([state()], [state(changed)])).toEqual(['planChanged Sigulda'])
    expect(between([state(changed)], [state(changed)])).toEqual([])
    expect(
      between([state({ standing: 'requested' })], [state({ standing: 'requested', ...changed })]),
    ).toEqual([])
    // Accepted to a ride whose plan also changed is one piece of news.
    expect(between([state({ standing: 'requested' })], [state(changed)])).toEqual([
      'accepted Sigulda',
    ])
  })

  it('tells joined and asking riders of a cancelled ride, once', () => {
    const cancelled = { cancelled: true }
    expect(between([state()], [state(cancelled)])).toEqual(['cancelled Sigulda'])
    expect(
      between([state({ standing: 'requested' })], [state({ standing: 'requested', ...cancelled })]),
    ).toEqual(['cancelled Sigulda'])
    expect(between([state(cancelled)], [state(cancelled)])).toEqual([])
    expect(between([state(cancelled)], [gone('declined')])).toEqual([])
  })

  it('says cancelled when the ride went with its leader’s account, and nothing once it is over', () => {
    expect(between([state()], [])).toEqual(['cancelled Sigulda'])
    expect(between([state({ departsAt: '2026-12-15T10:00:00Z' })], [])).toEqual([])
  })

  it('says nothing about what the rider did: joined, left, or blocked the leader', () => {
    expect(between([], [state()])).toEqual([])
    expect(between([state()], [state({ standing: 'left' })])).toEqual([])
    expect(between([state()], [gone('left')])).toEqual([])
  })
})

describe('on a ride the rider leads', () => {
  it('tells of every new request, also on a ride the phone did not know yet', () => {
    expect(between([leads({ asking: ['a'] })], [leads({ asking: ['a', 'b', 'c'] })])).toEqual([
      'request Sigulda',
      'request Sigulda',
    ])
    expect(between([], [leads({ asking: ['a'] })])).toEqual(['request Sigulda'])
  })

  it('tells of a friend who joined at once, and of riders who left', () => {
    expect(between([leads()], [leads({ joined: ['a'] })])).toEqual(['riderJoined Sigulda'])
    expect(between([leads({ joined: ['a', 'b'] })], [leads({ joined: ['b'] })])).toEqual([
      'riderLeft Sigulda',
    ])
  })

  it('says nothing about its own answers: accepted, declined, removed, moved, cancelled', () => {
    expect(between([leads({ asking: ['a'] })], [leads({ joined: ['a'] })])).toEqual([])
    expect(between([leads({ asking: ['a'] })], [leads({ declined: ['a'] })])).toEqual([])
    expect(between([leads({ joined: ['a'] })], [leads({ declined: ['a'] })])).toEqual([])
    expect(between([leads()], [leads({ planChangedAt: TOMORROW })])).toEqual([])
    expect(between([leads({ joined: ['a'] })], [leads({ cancelled: true })])).toEqual([])
  })

  it('a request sent and withdrawn meanwhile is nothing', () => {
    expect(between([leads({ asking: ['a'] })], [leads()])).toEqual([])
  })
})

describe('the toast', () => {
  const t = (lng: string) => i18n.getFixedT(lng)
  const other = (extra: Partial<RideState> = {}) =>
    state({ id: 'cesis', destination: 'Cēsis', departsAt: '2026-12-18T10:00:00Z', ...extra })
  const toast = (before: RideState[], after: RideState[], lng = 'en') =>
    rideNewsToast(rideNews(knownRidesOf(before), after, NOW), t(lng))

  it('is none without news', () => {
    expect(toast([state()], [state()])).toBeNull()
  })

  // Every row of the approved table, in every language.
  const asked = [state({ standing: 'requested' })]
  const changed = [state({ planChangedAt: TOMORROW })]
  const cancelled = [state({ cancelled: true })]
  it.each([
    ['en', [leads()], [leads({ asking: ['a'] })], 'New request to join: Sigulda', false],
    ['lv', [leads()], [leads({ asking: ['a'] })], 'Jauns lūgums pievienoties: Sigulda', false],
    ['ru', [leads()], [leads({ asking: ['a'] })], 'Новый запрос в выезд: Sigulda', false],
    ['en', asked, [state()], "You're in: Sigulda", false],
    ['lv', asked, [state()], 'Tu brauc līdzi: Sigulda', false],
    ['ru', asked, [state()], 'Ты едешь: Sigulda', false],
    ['en', [leads()], [leads({ joined: ['a'] })], 'A rider joined: Sigulda', false],
    ['lv', [leads()], [leads({ joined: ['a'] })], 'Braucējs pievienojās: Sigulda', false],
    ['ru', [leads()], [leads({ joined: ['a'] })], 'Райдер присоединился: Sigulda', false],
    ['en', [leads({ joined: ['a'] })], [leads()], 'A rider left: Sigulda', false],
    ['lv', [leads({ joined: ['a'] })], [leads()], 'Braucējs pameta izbraucienu: Sigulda', false],
    ['ru', [leads({ joined: ['a'] })], [leads()], 'Райдер покинул выезд: Sigulda', false],
    ['en', [state()], changed, 'Plan changed: Sigulda', false],
    ['lv', [state()], changed, 'Plāns mainīts: Sigulda', false],
    ['ru', [state()], changed, 'План изменился: Sigulda', false],
    ['en', [state()], cancelled, 'Ride-out cancelled: Sigulda', true],
    ['lv', [state()], cancelled, 'Izbrauciens atcelts: Sigulda', true],
    ['ru', [state()], cancelled, 'Выезд отменён: Sigulda', true],
    ['en', [state()], [gone('declined')], "You're no longer on this ride-out: Sigulda", true],
    ['lv', [state()], [gone('declined')], 'Tu vairs nebrauc šajā izbraucienā: Sigulda', true],
    ['ru', [state()], [gone('declined')], 'Ты больше не в этом выезде: Sigulda', true],
  ])('%s: %#', (lng, before, after, message, long) => {
    expect(toast(before, after, lng)).toMatchObject({ message, long })
  })

  it('counts several changes, in every plural form', () => {
    const riders = (n: number) => Array.from({ length: n }, (_, i) => `r${i}`)
    const requests = (n: number, lng: string) =>
      toast([leads()], [leads({ asking: riders(n) })], lng)?.message
    expect(requests(2, 'en')).toBe('2 changes to your ride-outs')
    expect(requests(2, 'lv')).toBe('2 izmaiņas tavos izbraucienos')
    expect(requests(11, 'lv')).toBe('11 izmaiņu tavos izbraucienos')
    expect(requests(2, 'ru')).toBe('2 изменения в твоих выездах')
    expect(requests(5, 'ru')).toBe('5 изменений в твоих выездах')
  })

  it('always names a removal or a cancellation, the first to leave first, with the number of the rest', () => {
    const before = [other(), state(), leads({ id: 'kolka', destination: 'Kolka' })]
    const after = [
      other({ cancelled: true }),
      gone('declined'),
      leads({ id: 'kolka', destination: 'Kolka', asking: ['a'] }),
    ]
    expect(toast(before, after)).toEqual({
      message: "You're no longer on this ride-out: Sigulda (+2 more)",
      icon: 'info',
      long: true,
    })
    expect(toast(before, after, 'lv')?.message).toBe(
      'Tu vairs nebrauc šajā izbraucienā: Sigulda (un vēl 2)',
    )
    expect(toast(before, after, 'ru')?.message).toBe(
      'Ты больше не в этом выезде: Sigulda (и ещё 2)',
    )
  })

  it('shows a destination as it was typed', () => {
    const typed = '{{count}} $t(rideOut.live.more) <b>Cēsis</b>'
    expect(
      toast([state({ destination: typed })], [state({ destination: typed, cancelled: true })])
        ?.message,
    ).toBe(`Ride-out cancelled: ${typed}`)
  })
})
