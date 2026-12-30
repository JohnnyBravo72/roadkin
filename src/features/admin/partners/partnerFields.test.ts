import { describe, expect, it } from 'vitest'
import type { PartnerFields } from '../../../lib/api/partners'
import { partnerError, tidyPartner } from './partnerFields'

const base: PartnerFields = {
  category: 'eat',
  name: 'Kafejnīca Ceļš',
  description: { en: 'Soup', lv: 'Zupa' },
  website: null,
  phone: null,
  email: null,
  languages: [],
  status: 'draft',
  sponsored: false,
  testersOnly: false,
}

describe('a partner before saving (M9 task 1)', () => {
  it('tidies spaces and leaves out empty texts', () => {
    expect(
      tidyPartner({ ...base, name: ' Ceļš ', description: { en: ' Soup ', ru: '  ' }, phone: ' ' }),
    ).toEqual({ ...base, name: 'Ceļš', description: { en: 'Soup' }, phone: null })
  })

  it.each([
    ['name', { name: '' }],
    ['description', { description: { en: 'x'.repeat(1001) } }],
    ['published', { status: 'published' as const, description: { en: 'Soup' } }],
    ['website', { website: 'http://moto.lv' }],
    ['phone', { phone: '12-34' }],
    ['towPhone', { category: 'tow' as const }],
    ['email', { email: 'nobody' }],
  ])('says what is wrong: %s', (error, change) => {
    expect(partnerError({ ...base, ...change })).toBe(error)
  })

  it('accepts a published partner with English and Latvian, and a tow with a number', () => {
    expect(partnerError({ ...base, status: 'published' })).toBeNull()
    expect(
      partnerError({ ...base, category: 'tow', phone: '+371 20000000', website: 'https://a.lv' }),
    ).toBeNull()
  })
})
