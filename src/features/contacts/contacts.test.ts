import { afterEach, describe, expect, it } from 'vitest'
import type { EmergencyContact } from '../../lib/api/contacts'
import { contactLink, openedContactLink, takeContactLinkFromAddress } from './contactLink'
import { forgetContacts, keepContacts, keptContacts } from './keptContacts'
import { showPhone, toPhone } from './phone'
import { smsLink, smsPhone } from './sms'

describe('a phone number', () => {
  it.each([
    ['+371 26 000 001', '+37126000001'],
    ['26000001', '+37126000001'],
    ['00371 26-000-001', '+37126000001'],
    ['+44 (20) 7946 0958', '+442079460958'],
  ])('%s is %s', (typed, phone) => {
    expect(toPhone(typed)).toBe(phone)
  })

  it.each(['112', '', 'mamma', '+0 123 456 789', '2600000', '+371 26 000 001 x'])(
    '"%s" is not one',
    (typed) => {
      expect(toPhone(typed)).toBeNull()
    },
  )

  it('reads easily when it is Latvian', () => {
    expect(showPhone('+37126000001')).toBe('+371 26 000 001')
    expect(showPhone('+442079460958')).toBe('+442079460958')
  })
})

describe('a text from the own phone', () => {
  const two = ['+37126000001', '+37126000002']

  it('opens with every number and the words, in the form each phone wants', () => {
    expect(smsLink(two, 'Help & hurry', 'other')).toBe(
      'sms:+37126000001,+37126000002?body=Help%20%26%20hurry',
    )
    expect(smsLink(two, 'Help & hurry', 'apple')).toBe(
      'sms:/open?addresses=+37126000001,+37126000002&body=Help%20%26%20hurry',
    )
    expect(smsLink([two[0]], 'Hi', 'apple')).toBe('sms:+37126000001&body=Hi')
  })

  it('knows an iPad that says it is a Mac', () => {
    expect(smsPhone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)', 5)).toBe('apple')
    expect(smsPhone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('apple')
    expect(smsPhone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('other')
    expect(smsPhone('Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5)).toBe('other')
  })
})

describe('the opt-out link', () => {
  afterEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
  })

  it('opens its own page, and the token leaves the address', () => {
    const link = new URL(contactLink('ABCDEFGHJKMNPQRT', 'lv', 'https://example.test/roadkin/'))
    window.history.replaceState(null, '', `/${link.hash}`)
    expect(takeContactLinkFromAddress('/')).toBe(true)
    expect(window.location.pathname).toBe('/contact')
    expect(window.location.href).not.toContain('ABCDEFGHJKMNPQRT')
    expect(openedContactLink()).toEqual({ token: 'ABCDEFGHJKMNPQRT', language: 'lv' })
  })

  it('leaves every other address alone', () => {
    window.history.replaceState(null, '', '/#rider=ABCDEFGHJKMNPQRT')
    expect(takeContactLinkFromAddress('/')).toBe(false)
    expect(window.location.hash).toBe('#rider=ABCDEFGHJKMNPQRT')
  })
})

describe('the contacts kept on this phone', () => {
  const contact = (name: string, optedOut = false): EmergencyContact => ({
    id: name,
    name,
    phone: optedOut ? null : '+37126000001',
    language: 'lv',
    token: 'ABCDEFGHJKMNPQRT',
    noticeOpened: false,
    optedOut,
  })

  it('are only those who can be reached, without their link', () => {
    keepContacts([contact('Mamma'), contact('Ojārs', true)])
    expect(keptContacts()).toEqual([{ name: 'Mamma', phone: '+37126000001', language: 'lv' }])
    // They opted out meanwhile.
    keepContacts([contact('Mamma', true)])
    expect(keptContacts()).toEqual([])
    keepContacts([contact('Mamma')])
    forgetContacts()
    expect(keptContacts()).toEqual([])
  })
})
