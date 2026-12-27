/**
 * The quest completion card (M10 task 4, RK-177, RK-142; DESIGN.md): drawn on the phone from the
 * rider's own check-in photos, never stored on the server. A grid of up to nine photos (D85), the
 * quest's name in the display font, the date and time, checkpoints and points, and the RoadKin wordmark; no map and
 * no coordinates. Story 1080 × 1920 or post 1080 × 1350.
 */

/** Photos on a card, at most; with more, the rider picks which (D85). */
export const CARD_PHOTOS = 9

export type CardFormat = 'story' | 'post'

export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
}

/** A picture to draw, with its own size. */
export interface CardPhoto {
  image: CanvasImageSource
  width: number
  height: number
}

export interface CardContent {
  photos: CardPhoto[]
  /** Above the title, e.g. "Quest complete". */
  eyebrow: string
  title: string
  /** The date and time, checkpoints and points, each already in the rider's language. */
  facts: string[]
  /** The wordmark's two parts, as on Sign in. */
  brand: [string, string]
}

/** The design's colours and fonts, read from the page's tokens so none is written twice. */
export interface CardLook {
  night: string
  night3: string
  paper: string
  muted: string
  accent: string
  sun: string
  display: string
  body: string
}

/** How many photos each row holds from five on, the wider pictures first. */
const ROWS: Record<number, number[]> = {
  5: [2, 3],
  6: [3, 3],
  7: [2, 2, 3],
  8: [2, 3, 3],
  9: [3, 3, 3],
}

/** Where each photo goes, for 1 to 9 photos in a width × height area with gaps between. */
export function photoCells(count: number, width: number, height: number, gap: number) {
  const half = (size: number) => (size - gap) / 2
  if (count <= 1) return [{ x: 0, y: 0, width, height }]
  if (count === 2) {
    return [
      { x: 0, y: 0, width: half(width), height },
      { x: half(width) + gap, y: 0, width: half(width), height },
    ]
  }
  if (count === 3) {
    return [
      { x: 0, y: 0, width: half(width), height },
      { x: half(width) + gap, y: 0, width: half(width), height: half(height) },
      { x: half(width) + gap, y: half(height) + gap, width: half(width), height: half(height) },
    ]
  }
  const rows = ROWS[Math.min(count, CARD_PHOTOS)] ?? [2, 2]
  const rowHeight = (height - gap * (rows.length - 1)) / rows.length
  return rows.flatMap((inRow, row) => {
    const cellWidth = (width - gap * (inRow - 1)) / inRow
    return Array.from({ length: inRow }, (_, i) => ({
      x: i * (cellWidth + gap),
      y: row * (rowHeight + gap),
      width: cellWidth,
      height: rowHeight,
    }))
  })
}

/** The part of a photo that fills a cell without stretching (the middle, as object-fit: cover). */
export function coverCrop(
  photo: { width: number; height: number },
  cell: { width: number; height: number },
) {
  const scale = Math.max(cell.width / photo.width, cell.height / photo.height)
  const width = cell.width / scale
  const height = cell.height / scale
  return { x: (photo.width - width) / 2, y: (photo.height - height) / 2, width, height }
}

/** Splits text into lines no wider than `max`, at most `lines` of them (the last ends with …). */
export function wrap(
  measure: (text: string) => number,
  text: string,
  max: number,
  lines: number,
): string[] {
  const out: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word
    if (measure(next) <= max || !line) {
      line = next
      continue
    }
    out.push(line)
    line = word
    if (out.length === lines) break
  }
  if (out.length < lines && line) out.push(line)
  if (out.length === lines && out.join(' ').length < text.trim().length) {
    let last = out[lines - 1]
    while (last && measure(`${last}…`) > max) last = last.slice(0, -1)
    out[lines - 1] = `${last.trimEnd()}…`
  }
  return out
}

export function drawCard(
  canvas: HTMLCanvasElement,
  format: CardFormat,
  content: CardContent,
  look: CardLook,
): void {
  const { width, height } = CARD_SIZES[format]
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return
  const pad = 72
  const gap = 8
  const photoHeight = Math.round(height * (format === 'story' ? 0.6 : 0.56))

  context.fillStyle = look.night
  context.fillRect(0, 0, width, height)

  // The photos, or the night-3 frame without any.
  const cells = photoCells(Math.min(content.photos.length, CARD_PHOTOS), width, photoHeight, gap)
  if (content.photos.length === 0) {
    context.fillStyle = look.night3
    context.fillRect(0, 0, width, photoHeight)
  }
  content.photos.slice(0, CARD_PHOTOS).forEach((photo, i) => {
    const cell = cells[i]
    const crop = coverCrop(photo, cell)
    context.drawImage(
      photo.image,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      cell.x,
      cell.y,
      cell.width,
      cell.height,
    )
  })

  // The words.
  let y = photoHeight + pad
  context.textBaseline = 'top'
  context.fillStyle = look.sun
  context.font = `700 34px ${look.body}`
  context.fillText(content.eyebrow.toUpperCase(), pad, y)
  y += 64

  const titleSize = format === 'story' ? 84 : 72
  context.fillStyle = look.paper
  context.font = `800 ${titleSize}px ${look.display}`
  const titleLines = wrap((t) => context.measureText(t).width, content.title, width - pad * 2, 3)
  for (const line of titleLines) {
    context.fillText(line, pad, y)
    y += Math.round(titleSize * 1.15)
  }
  y += 24

  context.font = `500 38px ${look.body}`
  for (const fact of content.facts) {
    context.fillStyle = look.muted
    context.fillText(fact, pad, y)
    y += 54
  }

  // The wordmark, at the bottom.
  context.font = `800 56px ${look.display}`
  context.textBaseline = 'alphabetic'
  const [road, kin] = content.brand
  context.fillStyle = look.paper
  context.fillText(road, pad, height - pad)
  context.fillStyle = look.accent
  context.fillText(kin, pad + context.measureText(road).width, height - pad)
}

/** The design's tokens as the page has them. */
export function cardLook(): CardLook {
  const style = getComputedStyle(document.documentElement)
  const token = (name: string) => style.getPropertyValue(name).trim()
  return {
    night: token('--night'),
    night3: token('--night-3'),
    paper: token('--paper'),
    muted: token('--muted'),
    accent: token('--accent'),
    sun: token('--sun'),
    display: token('--f-display'),
    body: token('--f-body'),
  }
}
