/** Database copies are kept for 14 days (project owner, 29 Dec 2026). */
export const KEEP_DAYS = 14

const NAME = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})$/

/**
 * Which of the folders in backups/ are copies old enough to delete: more than 14 days by the time
 * in their name, and never the newest one. Anything not named like a copy is left alone.
 */
export function oldDumps(names: readonly string[], now: number): string[] {
  const copies = names
    .flatMap((name) => {
      const at = NAME.exec(name)
      const time = at ? Date.parse(`${at[1]}T${at[2]}:${at[3]}:${at[4]}Z`) : NaN
      return Number.isNaN(time) ? [] : [{ name, time }]
    })
    .sort((a, b) => a.time - b.time)
  return copies
    .slice(0, -1)
    .filter(({ time }) => now - time > KEEP_DAYS * 86_400_000)
    .map(({ name }) => name)
}
