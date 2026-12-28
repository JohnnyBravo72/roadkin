/** What kind of phone this is, and nothing that tells one phone from another of its kind. */
export function phoneType(): 'iPhone' | 'iPad' | 'Android' | null {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  // An iPad's browser says it is a Mac; no Mac has a touch screen.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  return /Android/.test(ua) ? 'Android' : null
}

/** Opened from the home screen, not in a browser tab. */
export function isInstalledApp(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}
