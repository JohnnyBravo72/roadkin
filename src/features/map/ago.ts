/** "20 min ago", "3 days ago", in the rider's language; under a minute counts as one. */
export function ago(iso: string, language: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60_000))
  const format = new Intl.RelativeTimeFormat(language === 'en' ? 'en-GB' : language, {
    style: 'short',
  })
  if (minutes < 60) return format.format(-minutes, 'minute')
  if (minutes < 24 * 60) return format.format(-Math.round(minutes / 60), 'hour')
  return format.format(-Math.round(minutes / (24 * 60)), 'day')
}
