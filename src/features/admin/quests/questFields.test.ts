import { describe, expect, it } from 'vitest'
import type { QuestFields, QuestThemeFields } from '../../../lib/api/quests'
import { questError, themeError, tidyTexts } from './questFields'

const quest: QuestFields = {
  kind: 'thematic',
  themeId: 't1',
  partnerId: null,
  title: { en: 'Lighthouses', lv: 'Bākas' },
  summary: {},
  difficulty: 'medium',
  beginnerFriendly: false,
  inOrder: false,
  points: 100,
  availableFrom: null,
  availableUntil: null,
}
const theme: QuestThemeFields = {
  slug: 'coast',
  name: { en: 'Coast', lv: 'Piekraste' },
  icon: 'wave',
  position: 0,
  status: 'draft',
}

describe('a quest before saving (M9 task 3)', () => {
  it('trims texts and leaves out empty ones', () => {
    expect(tidyTexts({ en: ' Coast ', lv: '  ' })).toEqual({ en: 'Coast' })
  })

  it.each([
    ['title', { title: { en: 'x'.repeat(81) } }],
    ['summary', { summary: { lv: 'x'.repeat(601) } }],
    ['theme', { themeId: null }],
    ['partner', { kind: 'partner' as const, partnerId: null }],
    ['points', { points: 40 }],
    ['points', { points: 501 }],
    ['dates', { availableFrom: '2027-06-01', availableUntil: '2027-05-01' }],
  ])('says what is wrong: %s', (error, change) => {
    expect(questError({ ...quest, ...change })).toBe(error)
  })

  it('accepts a thematic draft and a partner one', () => {
    expect(questError(quest)).toBeNull()
    expect(questError({ ...quest, kind: 'partner', themeId: null, partnerId: 'p1' })).toBeNull()
  })

  it.each([
    ['slug', { slug: 'Coast road' }],
    ['name', { name: { en: 'Coast' } }],
    ['icon', { icon: '' }],
  ])('says what is wrong with a theme: %s', (error, change) => {
    expect(themeError({ ...theme, ...change })).toBe(error)
  })
})
