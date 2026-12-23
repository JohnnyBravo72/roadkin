import type { PartnerFields } from '../../../lib/api/partners'

/** What is wrong with a partner before it is saved, as the database would say (partners.sql). */
export type PartnerFieldError =
  'name' | 'description' | 'published' | 'website' | 'phone' | 'towPhone' | 'email'

export const NAME_MAX = 80
export const DESCRIPTION_MAX = 1000

/** Spaces tidied as the database wants them: none at either end; empty texts left out. */
export function tidyPartner(fields: PartnerFields): PartnerFields {
  const text = (value: string | null) => {
    const tidy = value?.trim() ?? ''
    return tidy === '' ? null : tidy
  }
  return {
    ...fields,
    name: fields.name.trim(),
    description: Object.fromEntries(
      Object.entries(fields.description)
        .map(([lang, value]) => [lang, value?.trim() ?? ''])
        .filter(([, value]) => value !== ''),
    ),
    website: text(fields.website),
    phone: text(fields.phone),
    email: text(fields.email),
  }
}

/** The first thing that is wrong with tidied fields, or null. */
export function partnerError(fields: PartnerFields): PartnerFieldError | null {
  if (fields.name.length < 1 || fields.name.length > NAME_MAX) return 'name'
  if (Object.values(fields.description).some((text) => (text ?? '').length > DESCRIPTION_MAX)) {
    return 'description'
  }
  if (fields.status === 'published' && (!fields.description.en || !fields.description.lv)) {
    return 'published'
  }
  if (fields.website && (fields.website.length > 200 || !/^https:\/\/\S+$/.test(fields.website))) {
    return 'website'
  }
  if (fields.phone && !/^\+?[0-9 ]{6,20}$/.test(fields.phone)) return 'phone'
  if (fields.category === 'tow' && !fields.phone) return 'towPhone'
  if (
    fields.email &&
    (fields.email.length > 120 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.email))
  ) {
    return 'email'
  }
  return null
}
