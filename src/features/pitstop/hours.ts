import { DAYS, type Day, type OpeningHours } from '../../lib/api/partners'

type Pair = [string, string]

/** A place's week and, when it says so, its public holidays (an empty list: closed). */
export interface Week {
  days: OpeningHours
  holidays: Pair[] | null
}

const OSM_DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)'
const RULE = new RegExp(`^(${DAY}(?:-${DAY})?(?:\\s*,\\s*${DAY}(?:-${DAY})?)*)?\\s*(.+)$`)
const TIME = /^([01]?\d|2[0-4]):([0-5]\d)\s*-\s*([01]?\d|2[0-4]):([0-5]\d)$/

function osmDays(text: string | undefined): (Day | 'ph')[] | null {
  if (!text) return [...DAYS]
  const days: (Day | 'ph')[] = []
  for (const part of text.split(',')) {
    const [first, last] = part.trim().split('-')
    if (first === 'PH') {
      if (last) return null
      days.push('ph')
      continue
    }
    const from = OSM_DAYS.indexOf(first ?? '')
    const to = last === undefined ? from : OSM_DAYS.indexOf(last)
    if (from < 0 || to < 0) return null
    // "Sa-We" goes over the weekend.
    for (let i = from; ; i = (i + 1) % 7) {
      days.push(DAYS[i]!)
      if (i === to) break
    }
  }
  return days
}

function osmTimes(text: string): Pair[] | null {
  if (/^(off|closed)$/i.test(text)) return []
  const pairs: Pair[] = []
  for (const part of text.split(',')) {
    const time = TIME.exec(part.trim())
    if (!time) return null
    pairs.push([
      `${time[1]!.padStart(2, '0')}:${time[2]}`,
      `${time[3]!.padStart(2, '0')}:${time[4]}`,
    ])
  }
  return pairs
}

/**
 * OpenStreetMap's opening hours ("Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off") as a week. Only the
 * plain forms, which nearly all our places use; anything else (seasons, "by appointment", open
 * ends) is null, and the page shows the text as it is: never a guess.
 */
export function osmWeek(text: string): Week | null {
  const plain = text.trim().replace(/;\s*$/, '')
  if (plain === '24/7') {
    return {
      days: Object.fromEntries(DAYS.map((day) => [day, [['00:00', '24:00']]])),
      holidays: null,
    }
  }
  // "…18:00, Sa 10:00-14:00": a comma before a day starts a new rule that adds to the others.
  const rules = plain
    .replace(new RegExp(`(\\d|off|closed)\\s*,\\s*(?=${DAY}\\b)`, 'g'), '$1;+')
    .split(';')
  const week: Week = { days: {}, holidays: null }
  for (const raw of rules) {
    const adds = raw.startsWith('+')
    const rule = RULE.exec(raw.replace(/^\+/, '').trim())
    const days = rule && osmDays(rule[1])
    const times = rule && osmTimes(rule[2]!.trim())
    if (!days || !times) return null
    for (const day of days) {
      if (day === 'ph') week.holidays = adds ? [...(week.holidays ?? []), ...times] : times
      else week.days[day] = adds ? [...(week.days[day] ?? []), ...times] : times
    }
  }
  return DAYS.some((day) => week.days[day]?.length) ? week : null
}

export interface HoursLine {
  /** The first and last day of a run with the same hours, by index from Monday. */
  from: number
  to: number
  pairs: Pair[]
}

/** The week in as few lines as it takes: days in a row with the same hours are one. */
export function hoursLines(days: OpeningHours): HoursLine[] {
  const lines: HoursLine[] = []
  DAYS.forEach((day, index) => {
    const pairs = days[day] ?? []
    const last = lines.at(-1)
    if (last && JSON.stringify(last.pairs) === JSON.stringify(pairs)) last.to = index
    else lines.push({ from: index, to: index, pairs })
  })
  return lines
}

export const isAllDay = (pairs: Pair[]) =>
  pairs.length === 1 && pairs[0]![0] === '00:00' && ['24:00', '00:00'].includes(pairs[0]![1])

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

/** The day (yyyy, mm, dd), the weekday from Monday and the minute in Latvia, where the places are. */
function inRiga(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Riga',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  )
  const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
  return {
    date,
    weekday: (date.getUTCDay() + 6) % 7,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  }
}

const FIXED_HOLIDAYS = [
  '1-1',
  '5-1',
  '5-4',
  '6-23',
  '6-24',
  '11-18',
  '12-24',
  '12-25',
  '12-26',
  '12-31',
]

/** Latvia's public holidays, when a place's usual hours say little. */
export function isHoliday(date: Date): boolean {
  const day = (d: Date) => `${d.getUTCMonth() + 1}-${d.getUTCDate()}`
  if (FIXED_HOLIDAYS.includes(day(date))) return true
  const before = (count: number) => day(new Date(date.getTime() - count * 86_400_000))
  // 4 May or 18 November on a weekend: the Monday after is free too.
  if (date.getUTCDay() === 1 && [1, 2].some((n) => ['5-4', '11-18'].includes(before(n))))
    return true
  // Good Friday, Easter Sunday and Monday (Meeus's rule for the Gregorian Easter).
  const year = date.getUTCFullYear()
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  const easter = Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1)
  return [-2, 0, 1].includes(Math.round((date.getTime() - easter) / 86_400_000))
}

export type OpenState =
  /** `until`: when it closes; null when it doesn't today. */
  | { open: true; until: string | null }
  /** `opens`: later today; null when not today. */
  | { open: false; opens: string | null }

/** Whether it is open at this moment; null on a public holiday, when its week doesn't tell. */
export function openState(days: OpeningHours, now: Date): OpenState | null {
  const { date, weekday, minute } = inRiga(now)
  if (isHoliday(date)) return null
  const pairsOf = (index: number) => days[DAYS[(index + 7) % 7]!] ?? []
  // Yesterday's hours may run past midnight.
  for (const [shift, pairs] of [
    [-1440, pairsOf(weekday - 1)],
    [0, pairsOf(weekday)],
  ] as const) {
    for (const [opens, closes] of pairs) {
      const from = minutes(opens) + shift
      const to = minutes(closes) + shift + (minutes(closes) <= minutes(opens) ? 1440 : 0)
      if (minute < from || minute >= to) continue
      if (to - from >= 1440) return { open: true, until: null }
      // A night past midnight may be two pairs: it closes when the second one does.
      const next = to === 1440 && pairsOf(weekday + 1).find(([first]) => first === '00:00')
      if (next) return { open: true, until: next[1] === '24:00' ? null : next[1] }
      return { open: true, until: closes === '24:00' ? '00:00' : closes }
    }
  }
  const later = pairsOf(weekday)
    .map(([opens]) => opens)
    .filter((opens) => minutes(opens) > minute)
    .sort()
  return { open: false, opens: later[0] ?? null }
}
