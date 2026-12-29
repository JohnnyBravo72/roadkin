/**
 * Pitstop's category drawings, from the project owner's originals (local only, never in the repo) to
 * the copies the app ships: npm run pitstop-art
 *
 * The originals have a solid dark background. It is taken out: each pixel becomes the drawing's ink
 * over a transparent one, so no box shows on a card or in a page's header. Each drawing gets one 2:1
 * picture as wide as a tile, and the page's header shows the same one across the screen. The originals
 * have about 570 px for that: they are doubled here and their edges drawn sharp again, which looks
 * better on a 3x phone than what the browser makes of them.
 */
import { mkdir, stat } from 'node:fs/promises'
import sharp from 'sharp'

const FROM = 'docs/inputs/pitstop-art'
const TO = 'src/assets/pitstop'
const SHEET = { width: 1120, height: 560 }

/**
 * The part of the original each one shows, twice as wide as high. The café, the shop and the gear are
 * cut off in the original: that side lies exactly on the picture's edge. A whole subject keeps room
 * around it, also where the frame reaches past the original (left or top below 0).
 * `fades`: cut off at the bottom too, where the name follows, so it goes out softly there.
 */
const DRAWINGS: Record<
  string,
  { name: string; left: number; top: number; width: number; fades?: true }
> = {
  eat: { name: 'Places to eat', left: 128, top: 16, width: 524 },
  stay: { name: 'Places to stay', left: 78, top: -2, width: 556 },
  instructor: { name: 'Instructors', left: 32, top: -8, width: 640 },
  shop: { name: 'Shops', left: 84, top: 13, width: 552 },
  service: { name: 'Service', left: 54, top: -14, width: 576, fades: true },
  school: { name: 'Moto schools', left: 76, top: -8, width: 580 },
  rent: { name: 'Rent', left: 94, top: -4, width: 580 },
  tow: { name: 'Bike evacuation', left: 58, top: -14, width: 598 },
}

await mkdir(TO, { recursive: true })
for (const [slug, { name, left, top, width, fades }] of Object.entries(DRAWINGS)) {
  const { data, info } = await sharp(`${FROM}/${name}.png`)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const pixels = info.width * info.height
  const night = [data[0]!, data[1]!, data[2]!]
  const above = (i: number) => Math.max(...night.map((value, c) => data[i * 3 + c]! - value))
  // The ink: what the solid parts of the drawing measure above the background.
  const levels = Array.from({ length: pixels }, (_, i) => above(i))
    .filter((level) => level > 60)
    .sort((a, b) => a - b)
  const full = levels[Math.floor(levels.length * 0.3)]!
  const solid = Array.from({ length: pixels }, (_, i) => i).filter((i) => above(i) >= full)
  const ink = night.map(
    (_, c) => solid.reduce((sum, i) => sum + data[i * 3 + c]!, 0) / solid.length,
  )

  const out = Buffer.alloc(pixels * 4)
  for (let i = 0; i < pixels; i++) {
    let alpha = Math.min(1, Math.max(0, above(i)) / full)
    // The background's own noise.
    if (alpha < 0.1) alpha = 0
    for (let c = 0; c < 3; c++) {
      const own = alpha > 0.5 ? night[c]! + (data[i * 3 + c]! - night[c]!) / alpha : ink[c]!
      out[i * 4 + c] = Math.round(Math.min(255, Math.max(0, own)))
    }
    out[i * 4 + 3] = Math.round(alpha * 255)
  }
  // The frame, transparent where it reaches past the original.
  const height = Math.round(width / 2)
  const frame = Buffer.alloc(width * height * 4)
  for (let y = Math.max(0, -top); y < height && y + top < info.height; y++) {
    const from = ((y + top) * info.width + left) * 4
    out.copy(frame, y * width * 4, from, from + width * 4)
  }
  const { data: big } = await sharp(frame, { raw: { width, height, channels: 4 } })
    .resize({ ...SHEET, fit: 'fill', kernel: 'mitchell' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  // Enlarging makes an edge as soft as it is wide: a steeper step makes it an edge again.
  for (let i = 3; i < big.length; i += 4) {
    const up = 1 - Math.floor(i / 4 / SHEET.width) / SHEET.height
    const edge = Math.min(1, Math.max(0, (big[i]! / 255 - 0.5) * 2 + 0.5))
    const alpha = fades ? edge * Math.min(1, up / 0.16) : edge
    big[i] = Math.round(alpha * 255)
    // Nothing under a transparent pixel: the file gets smaller.
    if (alpha === 0) big.fill(0, i - 3, i)
  }
  const file = `${TO}/${slug}.webp`
  await sharp(big, { raw: { ...SHEET, channels: 4 } })
    .webp({ quality: 45, alphaQuality: 45, effort: 6 })
    .toFile(file)
  const { size: bytes } = await stat(file)
  console.log(`${slug}: ${SHEET.width} × ${SHEET.height} px, ${(bytes / 1024).toFixed(1)} KB`)
}
