import type { QuestFields, QuestThemeFields, Texts } from '../../../lib/api/quests'

/** What is wrong before saving, as the database would say (quests.sql). */
export type QuestFieldError = 'title' | 'summary' | 'theme' | 'partner' | 'points' | 'dates'
export type ThemeFieldError = 'slug' | 'name' | 'icon'

export const TITLE_MAX = 80
export const SUMMARY_MAX = 600
export const THEME_NAME_MAX = 60

/** Spaces trimmed; empty texts left out. */
export function tidyTexts(texts: Texts): Texts {
  return Object.fromEntries(
    Object.entries(texts)
      .map(([lang, text]) => [lang, text?.trim() ?? ''])
      .filter(([, text]) => text !== ''),
  )
}

const tooLong = (texts: Texts, max: number) =>
  Object.values(texts).some((text) => (text ?? '').length > max)

export function questError(fields: QuestFields): QuestFieldError | null {
  if (tooLong(fields.title, TITLE_MAX)) return 'title'
  if (tooLong(fields.summary, SUMMARY_MAX)) return 'summary'
  if (fields.kind === 'thematic' && !fields.themeId) return 'theme'
  if (fields.kind === 'partner' && !fields.partnerId) return 'partner'
  if (!Number.isInteger(fields.points) || fields.points < 50 || fields.points > 500) return 'points'
  if (
    fields.availableFrom &&
    fields.availableUntil &&
    fields.availableFrom > fields.availableUntil
  ) {
    return 'dates'
  }
  return null
}

export function themeError(fields: QuestThemeFields): ThemeFieldError | null {
  if (fields.slug.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(fields.slug)) return 'slug'
  if (!fields.name.en || !fields.name.lv || tooLong(fields.name, THEME_NAME_MAX)) return 'name'
  if (!fields.icon) return 'icon'
  return null
}
