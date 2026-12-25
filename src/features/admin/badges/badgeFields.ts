import { BADGE_PAID_RULES, type BadgeFields, type BadgeRule } from '../../../lib/api/badges'

/** What is wrong before saving, as the database would say (supabase/migrations/*_badges.sql). */
export type BadgeFieldError =
  | 'slug'
  | 'name'
  | 'how'
  | 'threshold'
  | 'quest'
  | 'theme'
  | 'points'
  | 'pointsRule'
  | 'dates'
  | 'week'

export const BADGE_NAME_MAX = 40
export const BADGE_HOW_MAX = 200
/** A limited edition's first and last day are at least this many days apart (D60). */
export const LIMITED_MIN_DAYS = 7

const tooLong = (texts: Record<string, string | undefined>, max: number) =>
  Object.values(texts).some((text) => (text ?? '').length > max)

/** Days from one ISO date (yyyy-mm-dd) to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** Whether this rule may pay points: only what the database checked (quests, check-ins, km). */
export function mayPay(rule: BadgeRule): boolean {
  return (BADGE_PAID_RULES as readonly string[]).includes(rule)
}

export function badgeError(fields: BadgeFields): BadgeFieldError | null {
  if (fields.slug.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.slug)) return 'slug'
  if (!fields.name.en || !fields.name.lv || tooLong(fields.name, BADGE_NAME_MAX)) return 'name'
  if (!fields.how.en || !fields.how.lv || tooLong(fields.how, BADGE_HOW_MAX)) return 'how'
  if (fields.rule === 'quest') {
    if (!fields.questId) return 'quest'
  } else if (
    !Number.isInteger(fields.threshold) ||
    fields.threshold < 1 ||
    fields.threshold > 100_000
  ) {
    return 'threshold'
  }
  if (fields.rule === 'theme' && !fields.themeId) return 'theme'
  if (
    !Number.isInteger(fields.points) ||
    (fields.points !== 0 && (fields.points < 25 || fields.points > 250))
  ) {
    return 'points'
  }
  if (fields.points > 0 && !mayPay(fields.rule)) return 'pointsRule'
  if (Boolean(fields.startsOn) !== Boolean(fields.endsOn)) return 'dates'
  if (fields.startsOn && fields.endsOn) {
    if (daysBetween(fields.startsOn, fields.endsOn) < LIMITED_MIN_DAYS) return 'week'
  }
  return null
}

/** What the database keeps as it was once a badge is published: shown, not changed. */
export function lockedOnceLive(status: BadgeFields['status'] | null): boolean {
  return status !== null && status !== 'draft'
}
