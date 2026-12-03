/**
 * The intro (RK-029) shows once per device, on first launch, before Sign in. Skip or Get started
 * marks it seen. It is kept on this device only: the intro comes before signing in, so there is
 * no account to store it with yet.
 */
export const INTRO_SEEN_STORAGE_KEY = 'roadkin.introSeen'

export function hasSeenIntro(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setIntroSeen(): void {
  try {
    localStorage.setItem(INTRO_SEEN_STORAGE_KEY, '1')
  } catch {
    // Storage unavailable (private mode): the intro just shows again on the next launch.
  }
}
