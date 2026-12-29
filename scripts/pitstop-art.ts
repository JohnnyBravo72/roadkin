/**
 * Pitstop's category drawings, from the project owner's originals (local only, never in the repo) to
 * the copies the app ships: npm run pitstop-art
 *
 * The originals have a solid dark background. It is taken out: each pixel becomes the drawing's ink
 * over a transparent one, so no box shows on a card or in a page's header. Then every drawing is
 * trimmed and scaled until all cover about the same area on one 660 × 284 sheet, standing on its
 * lower edge: up to 220 px wide that is still a full pixel for each of a 3x phone's.
 */
import { mkdir, stat } from 'node:fs/promises'
import sharp from 'sharp'

const FROM = 'docs/inputs/pitstop-art'
const TO = 'src/assets/pitstop'
const SHEET = { width: 660, height: 284 }
/** The area every trimmed drawing is scaled to, in square pixels of the sheet. */
const AREA = 168_000

const DRAWINGS: Record<string, string> = {
  eat: 'Places to eat',
  stay: 'Places to stay',
  instructor: 'Instructors',
  shop: 'Shops',
  service: 'Service',
  school: 'Moto schools',
  rent: 'Rent',
  tow: 'Bike evacuation',
}

await mkdir(TO, { recursive: true })
for (const [slug, name] of Object.entries(DRAWINGS)) {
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
  const box = { left: info.width, top: info.height, right: 0, bottom: 0 }
  for (let i = 0; i < pixels; i++) {
    let alpha = Math.min(1, Math.max(0, above(i)) / full)
    // The background's own noise.
    if (alpha < 0.1) alpha = 0
    for (let c = 0; c < 3; c++) {
      const own = alpha > 0.5 ? night[c]! + (data[i * 3 + c]! - night[c]!) / alpha : ink[c]!
      out[i * 4 + c] = Math.round(Math.min(255, Math.max(0, own)))
    }
    out[i * 4 + 3] = Math.round(alpha * 255)
    if (alpha < 0.35) continue
    const [x, y] = [i % info.width, Math.floor(i / info.width)]
    box.left = Math.min(box.left, x)
    box.right = Math.max(box.right, x + 1)
    box.top = Math.min(box.top, y)
    box.bottom = Math.max(box.bottom, y + 1)
  }
  const [w, h] = [box.right - box.left, box.bottom - box.top]
  const scale = Math.min(Math.sqrt(AREA / (w * h)), SHEET.width / w, SHEET.height / h)
  const size = { width: Math.round(w * scale), height: Math.round(h * scale) }
  const drawing = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract({ left: box.left, top: box.top, width: w, height: h })
    .resize({ ...size, kernel: 'lanczos3' })
    .png()
    .toBuffer()
  const file = `${TO}/${slug}.webp`
  await sharp({ create: { ...SHEET, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      {
        input: drawing,
        left: Math.floor((SHEET.width - size.width) / 2),
        top: SHEET.height - size.height,
      },
    ])
    .webp({ quality: 70, alphaQuality: 70, effort: 6 })
    .toFile(file)
  const { size: bytes } = await stat(file)
  console.log(
    `${slug}: ${size.width} × ${size.height} px, scaled ${scale.toFixed(2)}, ${(bytes / 1024).toFixed(1)} KB`,
  )
}
