/**
 * Replays past rides through the recording code (M8 task 1): npm run replay-gpx -- <folder>.
 *
 * The folder holds GPX files of past rides, each only with the OK of the rider who rode it and
 * with its first and last kilometre cut off by that rider. It stays outside the repo and is
 * deleted after the test. This prints totals only: never a position, a place or a time of day.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { duration, km } from '../src/features/recording/format.ts'
import { analyseTrack } from '../src/features/recording/track.ts'
import { parseGpx } from './gpx.ts'

const folder = process.argv[2]
if (!folder) {
  console.error('Usage: npm run replay-gpx -- <folder with .gpx files, outside the repo>')
  process.exit(1)
}

const files = readdirSync(folder)
  .filter((name) => name.toLowerCase().endsWith('.gpx'))
  .sort()
if (!files.length) {
  console.error(`No .gpx files in ${folder}`)
  process.exit(1)
}

let totalM = 0
let totalRawM = 0
for (const name of files) {
  const { fixes, withoutTime } = parseGpx(readFileSync(join(folder, name), 'utf8'))
  const s = analyseTrack(fixes)
  totalM += s.distanceM
  totalRawM += s.rawDistanceM
  const span = s.firstT !== null && s.lastT !== null ? s.lastT - s.firstT : 0
  const diff = s.rawDistanceM ? ((s.distanceM - s.rawDistanceM) / s.rawDistanceM) * 100 : 0
  const longestGap = s.gaps.reduce((max, g) => Math.max(max, g.to - g.from), 0)
  console.log(name)
  console.log(
    `  points ${s.readings}${withoutTime ? ` (and ${withoutTime} without a time, skipped)` : ''} · ${duration(span)}`,
  )
  console.log(
    `  distance ${km(s.distanceM)} km · every point joined ${km(s.rawDistanceM)} km (${diff >= 0 ? '+' : ''}${diff.toFixed(1)} %)`,
  )
  console.log(
    `  jumps dropped ${s.jumps} · moving ${duration(s.movingMs)} · auto-paused ${duration(s.pausedMs)} · stops of 2 min or more ${s.stops.length}`,
  )
  console.log(
    `  gaps over 1 min ${s.gaps.length}${s.gaps.length ? ` (longest ${duration(longestGap)})` : ''}`,
  )
}
console.log(
  `\n${files.length} files · distance ${km(totalM)} km · every point joined ${km(totalRawM)} km`,
)
