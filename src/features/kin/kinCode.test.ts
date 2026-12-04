import { describe, expect, it } from 'vitest'
import {
  formatKinCode,
  isKinCodeShape,
  KIN_CODE_ALPHABET,
  kinCodeFromHash,
  kinInviteLink,
  normalizeKinCode,
} from './kinCode'

describe('Kin codes', () => {
  it('use 31 characters, none of them look-alikes (0, 1, I, L, O)', () => {
    expect(KIN_CODE_ALPHABET).toHaveLength(31)
    expect(KIN_CODE_ALPHABET).not.toMatch(/[01ILO]/)
    expect(new Set(KIN_CODE_ALPHABET).size).toBe(31)
  })

  it('read what riders type or paste: any case, dashes and spaces', () => {
    expect(normalizeKinCode('k7qm-4xpa')).toBe('K7QM4XPA')
    expect(normalizeKinCode('  K7QM 4XPA\n')).toBe('K7QM4XPA')
    expect(normalizeKinCode('')).toBe('')
  })

  it('know the shape of a code before asking the database', () => {
    expect(isKinCodeShape('K7QM4XPA')).toBe(true)
    expect(isKinCodeShape('K7QM4XP')).toBe(false) // 7 characters
    expect(isKinCodeShape('K7QM4XPAA')).toBe(false) // 9
    expect(isKinCodeShape('K7QM4XP0')).toBe(false) // 0 is not used
    expect(isKinCodeShape('k7qm4xpa')).toBe(false) // normalize first
  })

  it('are shown in two halves', () => {
    expect(formatKinCode('K7QM4XPA')).toBe('K7QM-4XPA')
    expect(formatKinCode('k7qm 4xpa')).toBe('K7QM-4XPA')
    expect(formatKinCode('ABC')).toBe('ABC')
  })

  it("travel after # on the app's root page, which answers 200 on GitHub Pages", () => {
    expect(kinInviteLink('k7qm-4xpa', 'https://johnnybravo72.github.io/roadkin/')).toBe(
      'https://johnnybravo72.github.io/roadkin/#kin=K7QM4XPA',
    )
  })

  it('are read back from the fragment', () => {
    expect(kinCodeFromHash('#kin=K7QM4XPA')).toBe('K7QM4XPA')
    expect(kinCodeFromHash('#kin=k7qm-4xpa')).toBe('K7QM4XPA')
    expect(kinCodeFromHash('#other=1&kin=K7QM4XPA')).toBe('K7QM4XPA')
    expect(kinCodeFromHash('#kin=')).toBeNull()
    expect(kinCodeFromHash('#error=access_denied')).toBeNull()
    expect(kinCodeFromHash('')).toBeNull()
  })
})
