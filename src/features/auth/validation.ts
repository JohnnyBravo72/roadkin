import type { AuthErrorKey } from '../../lib/api/auth'
import { tidyText } from '../profile/profileFields'

/** Every message a sign-in form can show (keys under auth.errors in the language files). */
export type FormErrorKey =
  | AuthErrorKey
  | 'enterName'
  | 'enterEmail'
  | 'enterPassword'
  | 'passwordTooShort'
  | 'enterCode'
  | 'google'
  | 'googleExpired'

export const MIN_PASSWORD_LENGTH = 8

/** Supabase sends 6-digit codes by default; a project can be set to up to 10. */
const CODE_PATTERN = /^\d{6,10}$/

/** Checks done in the app before anything is sent. */
export function emailError(email: string): FormErrorKey | null {
  const value = email.trim()
  if (!value) return 'enterEmail'
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'invalidEmail'
}

/** A new account needs a name, so nobody is called rider_… (30 Dec 2026). */
export function nameError(name: string): FormErrorKey | null {
  return tidyText(name) ? null : 'enterName'
}

export function newPasswordError(password: string): FormErrorKey | null {
  return password.length >= MIN_PASSWORD_LENGTH ? null : 'passwordTooShort'
}

export function codeError(code: string): FormErrorKey | null {
  return CODE_PATTERN.test(code) ? null : 'enterCode'
}
