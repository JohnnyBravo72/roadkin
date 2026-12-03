/**
 * The made-up Supabase project e2e tests run against. Its address never resolves: every request
 * to it is answered inside the test (see supabaseMock.ts), so no test can reach the real
 * project or create a real user.
 */
export const FAKE_SUPABASE_URL = 'https://supabase.e2e.test'
export const FAKE_SUPABASE_ANON_KEY = 'e2e-anon-key'

/** What the app's builds and dev server get instead of .env.local. */
export const fakeSupabaseEnv = {
  VITE_SUPABASE_URL: FAKE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: FAKE_SUPABASE_ANON_KEY,
}

/** localStorage key for "Continue as guest" (src/features/auth/guest.ts). */
export const GUEST_STORAGE_KEY = 'roadkin.guest'

/** localStorage key for "the intro was seen on this device" (src/features/onboarding/introSeen.ts). */
export const INTRO_SEEN_STORAGE_KEY = 'roadkin.introSeen'

/**
 * Browser storage of a returning guest (who has seen the intro), so tests open on Home like
 * before sign-in existed. Tests of the first launch and of signing in start empty instead.
 */
export function guestStorage(origin: string) {
  return {
    cookies: [],
    origins: [
      {
        origin,
        localStorage: [
          { name: GUEST_STORAGE_KEY, value: '1' },
          { name: INTRO_SEEN_STORAGE_KEY, value: '1' },
        ],
      },
    ],
  }
}
