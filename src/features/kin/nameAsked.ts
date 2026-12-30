/**
 * A rider without a name is asked for one once (project owner, 30 Dec 2026). Kept on this phone:
 * whose account was asked. Saving a name ends it everywhere.
 */
export const NAME_ASKED_KEY = 'roadkin.nameAsked'

export function nameAsked(riderId: string): boolean {
  try {
    return localStorage.getItem(NAME_ASKED_KEY) === riderId
  } catch {
    // No storage: better not asked than asked at every opening.
    return true
  }
}

export function rememberNameAsked(riderId: string): void {
  try {
    localStorage.setItem(NAME_ASKED_KEY, riderId)
  } catch {
    // Unavailable storage: nameAsked() says so too.
  }
}
