import { RADII, type Texts } from '../../../lib/api/quests'

/** What is wrong with a checkpoint before saving (quests.sql, and what publishing needs). */
export type CheckpointFieldError =
  'cpName' | 'cpPhotoRule' | 'cpHint' | 'cpPoint' | 'cpOutside' | 'cpRadius'

export const CP_NAME_MAX = 80
export const CP_RULE_MAX = 200
export const CP_HINT_MAX = 300

const tooLong = (texts: Texts, max: number) =>
  Object.values(texts).some((text) => (text ?? '').length > max)

export function checkpointError(fields: {
  name: Texts
  photoRule: Texts
  hint: Texts
  point: { lat: number; lng: number } | null
  radiusM: number
}): CheckpointFieldError | null {
  // English and Latvian now, so publishing never fails on them later (D25).
  if (!fields.name.en || !fields.name.lv || tooLong(fields.name, CP_NAME_MAX)) return 'cpName'
  if (!fields.photoRule.en || !fields.photoRule.lv || tooLong(fields.photoRule, CP_RULE_MAX)) {
    return 'cpPhotoRule'
  }
  if (tooLong(fields.hint, CP_HINT_MAX)) return 'cpHint'
  if (!fields.point) return 'cpPoint'
  const { lat, lng } = fields.point
  if (lat < 53.5 || lat > 60 || lng < 20 || lng > 28.5) return 'cpOutside'
  if (!(RADII as readonly number[]).includes(fields.radiusM)) return 'cpRadius'
  return null
}
