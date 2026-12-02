import { describe, expect, it } from 'vitest'
import { codeError, emailError, newPasswordError } from './validation'

describe('sign-in form checks', () => {
  it('needs a plausible email address', () => {
    expect(emailError('')).toBe('enterEmail')
    expect(emailError('   ')).toBe('enterEmail')
    expect(emailError('rider')).toBe('invalidEmail')
    expect(emailError('rider@road')).toBe('invalidEmail')
    expect(emailError(' rider@road.lv ')).toBeNull()
  })

  it('needs new passwords of at least 8 characters', () => {
    expect(newPasswordError('1234567')).toBe('passwordTooShort')
    expect(newPasswordError('12345678')).toBeNull()
  })

  it('needs a code of 6 to 10 digits', () => {
    expect(codeError('12345')).toBe('enterCode')
    expect(codeError('123456')).toBeNull()
    expect(codeError('12345678')).toBeNull()
    expect(codeError('12345678901')).toBe('enterCode')
    expect(codeError('12a456')).toBe('enterCode')
  })
})
