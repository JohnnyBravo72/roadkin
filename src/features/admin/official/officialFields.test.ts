import { describe, expect, it } from 'vitest'
import type { OfficialFields } from '../../../lib/api/officialChallenges'
import { officialError } from './officialFields'

const fields = (extra: Partial<OfficialFields> = {}): OfficialFields => ({
  slug: 'castle-month',
  title: { en: 'Castle month', lv: 'Piļu mēnesis' },
  summary: { en: 'Two castle quests.', lv: 'Divi piļu uzdevumi.' },
  goal: 'quests',
  goalValue: 2,
  themeId: null,
  partnerId: null,
  badgeId: null,
  points: 100,
  startsOn: '2027-05-01',
  endsOn: '2027-05-31',
  status: 'draft',
  ...extra,
})

describe('an official challenge before saving', () => {
  it('is fine as the database would take it', () => {
    expect(officialError(fields())).toBeNull()
    expect(officialError(fields({ goal: 'km', goalValue: 500, points: 0 }))).toBeNull()
  })

  it('needs a short name, a title and a summary in English and Latvian', () => {
    expect(officialError(fields({ slug: 'Castle Month' }))).toBe('slug')
    expect(officialError(fields({ title: { en: 'Castle month' } }))).toBe('title')
    expect(officialError(fields({ summary: { lv: 'Divi.' } }))).toBe('summary')
  })

  it('has a goal of at least one, and names the theme for quests in a theme', () => {
    expect(officialError(fields({ goalValue: 0 }))).toBe('goalValue')
    expect(officialError(fields({ goal: 'quests_in_theme' }))).toBe('theme')
    expect(officialError(fields({ goal: 'quests_in_theme', themeId: 't1' }))).toBeNull()
  })

  it('pays nothing or 25 to 500 points, and runs at least a week', () => {
    expect(officialError(fields({ points: 10 }))).toBe('points')
    expect(officialError(fields({ points: 600 }))).toBe('points')
    expect(officialError(fields({ endsOn: '2027-05-07' }))).toBe('days')
    expect(officialError(fields({ endsOn: '2027-05-08' }))).toBeNull()
  })
})
