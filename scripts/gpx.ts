import type { Fix } from '../src/features/recording/track.ts'

/**
 * Reads the track points of a GPX file (M8 task 1, the replay of past rides). GPX has no
 * accuracy, so every point gets `accuracyM`; points without a time can't be replayed and are
 * counted instead.
 */
export function parseGpx(text: string, accuracyM = 5): { fixes: Fix[]; withoutTime: number } {
  const fixes: Fix[] = []
  let withoutTime = 0
  const points = text.matchAll(/<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g)
  for (const [, attributes, body = ''] of points) {
    const lat = Number(/\blat\s*=\s*["']([^"']+)["']/.exec(attributes)?.[1])
    const lon = Number(/\blon\s*=\s*["']([^"']+)["']/.exec(attributes)?.[1])
    const time = /<time>\s*([^<\s]+)\s*<\/time>/.exec(body)?.[1]
    const t = time ? Date.parse(time) : NaN
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    if (!Number.isFinite(t)) {
      withoutTime++
      continue
    }
    fixes.push({ t, lat, lon, acc: accuracyM })
  }
  return { fixes, withoutTime }
}
