/**
 * Times, durations and km for the recording test's report and the GPX replay script (M8 task 1).
 * No imports, so the script runs it in Node as it is.
 */

const two = (n: number) => String(n).padStart(2, '0')

/** 14:05:09 in the phone's time zone. */
export function clock(t: number): string {
  const d = new Date(t)
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

/** 2 min 35 s, 1 h 05 min, 40 s. */
export function duration(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`
  return `${Math.floor(m / 60)} h ${two(m % 60)} min`
}

export const km = (m: number) => (m / 1000).toFixed(2)
