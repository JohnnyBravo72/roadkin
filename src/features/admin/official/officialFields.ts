import type { OfficialFields } from '../../../lib/api/officialChallenges'
import { daysBetween, LIMITED_MIN_DAYS } from '../badges/badgeFields'

/** What is wrong before saving, as the database would say (*_official_challenges.sql). */
export type OfficialFieldError =
  'slug' | 'title' | 'summary' | 'goalValue' | 'theme' | 'points' | 'days'

export const OFFICIAL_TITLE_MAX = 60
export const OFFICIAL_SUMMARY_MAX = 300

const tooLong = (texts: Record<string, string | undefined>, max: number) =>
  Object.values(texts).some((text) => (text ?? '').length > max)

export function officialError(fields: OfficialFields): OfficialFieldError | null {
  if (fields.slug.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.slug)) return 'slug'
  if (!fields.title.en || !fields.title.lv || tooLong(fields.title, OFFICIAL_TITLE_MAX)) {
    return 'title'
  }
  if (!fields.summary.en || !fields.summary.lv || tooLong(fields.summary, OFFICIAL_SUMMARY_MAX)) {
    return 'summary'
  }
  if (!Number.isInteger(fields.goalValue) || fields.goalValue < 1 || fields.goalValue > 100_000) {
    return 'goalValue'
  }
  if (fields.goal === 'quests_in_theme' && !fields.themeId) return 'theme'
  if (
    !Number.isInteger(fields.points) ||
    (fields.points !== 0 && (fields.points < 25 || fields.points > 500))
  ) {
    return 'points'
  }
  if (
    !fields.startsOn ||
    !fields.endsOn ||
    daysBetween(fields.startsOn, fields.endsOn) < LIMITED_MIN_DAYS
  ) {
    return 'days'
  }
  return null
}
