/**
 * Levels (D29, RK-229): ten named levels that show the points a rider has earned since joining. A
 * level unlocks nothing; spending or expiring points never lowers it (my_points' `earned`).
 */

/** The points each level starts at, from level 1. */
export const LEVEL_STARTS = [0, 100, 300, 600, 1000, 1500, 2200, 3000, 4000, 5500] as const

/** A level, 1 to 10: its name is points.levels.<number> in the language files. */
export type LevelNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

export interface Level {
  number: LevelNumber
  /** Where the next level starts, or null at the top. */
  next: number | null
  /** How far to the next level, 0 to 1 (1 at the top). */
  part: number
}

export function levelOf(earned: number): Level {
  const points = Math.max(0, earned)
  let index = 0
  while (index + 1 < LEVEL_STARTS.length && points >= LEVEL_STARTS[index + 1]) index += 1
  const from = LEVEL_STARTS[index]
  const next = index + 1 < LEVEL_STARTS.length ? LEVEL_STARTS[index + 1] : null
  return {
    number: (index + 1) as LevelNumber,
    next,
    part: next === null ? 1 : (points - from) / (next - from),
  }
}
