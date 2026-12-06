/**
 * Every screen's address, relative to the app's base path. Keys keep the code name "Kin" for
 * Friends (CLAUDE.md); the addresses are what riders see.
 */
export const paths = {
  // The five tabs
  home: '/',
  quest: '/quest',
  ride: '/ride',
  map: '/map',
  apex: '/apex',
  // From Home
  garage: '/garage',
  kin: '/friends',
  progress: '/progress',
  settings: '/settings',
  // Settings
  account: '/settings/account',
  profile: '/settings/profile',
  password: '/settings/password',
  deleteAccount: '/settings/delete-account',
  privacy: '/settings/privacy',
  privacyProfile: '/settings/privacy/profile',
  privacyQuests: '/settings/privacy/quests',
  privacyFind: '/settings/privacy/find',
  language: '/settings/language',
  about: '/settings/about',
  // Before the app
  intro: '/welcome',
  signIn: '/sign-in',
  styleCheck: '/style-check',
} as const

/**
 * Addresses of screens that moved or went (M3), still reachable from bookmarks, history entries
 * and links outside the app.
 */
export const movedPaths: Readonly<Record<string, string>> = {
  '/ride-out': paths.ride,
  '/adventure': paths.ride,
  '/weather': paths.home,
  '/garage/kin': paths.kin,
  '/garage/profile': paths.profile,
  '/garage/delete-account': paths.deleteAccount,
}
