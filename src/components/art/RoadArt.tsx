import { Icon } from '../icons/Icon'
import type { IconName } from '../icons/iconNames'
import './RoadArt.css'

/** The Map's own dots: food green, garages gold, fuel paper, the rest cyan (DESIGN.md §2). */
export type ArtTone = 'moss' | 'sun' | 'visor' | 'paper'

const TONES: Partial<Record<IconName, ArtTone>> = {
  cup: 'moss',
  wrench: 'sun',
  trophy: 'sun',
  helmet: 'sun',
  ticket: 'sun',
  fuel: 'paper',
  user: 'paper',
  phone: 'paper',
}
const toneOf = (icon: IconName): ArtTone => TONES[icon] ?? 'visor'

/** The hill lines: each a slow wave, lower and flatter towards the rider. */
const HILLS = Array.from({ length: 6 }, (_, i) => {
  const y = 62 + i * 20
  const lift = 30 - i * 4
  return `M-10 ${y} C 60 ${y - lift}, 120 ${y + lift * 0.6}, 200 ${y - lift * 0.3} S 330 ${y - lift}, 410 ${y + lift * 0.2}`
})
const ROAD = 'M150 245 C 170 200, 290 190, 262 150 S 170 120, 206 92 S 262 74, 252 60'

/**
 * Artwork where there is no photo (visual refresh, 28 Dec 2026): hill lines at night and a road
 * into them, drawn from the design tokens, with the category's icon. Decorative; nothing to load.
 */
export function RoadArt({
  icon,
  tone = icon ? toneOf(icon) : 'visor',
}: {
  icon?: IconName
  tone?: ArtTone
}) {
  return (
    <span className={`road-art is-${tone}`} aria-hidden="true">
      <svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" focusable="false">
        <g className="road-art__hills">
          {HILLS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <path className="road-art__road" d={ROAD} />
        <path className="road-art__line" d={ROAD} />
      </svg>
      {icon ? <Icon name={icon} /> : null}
    </span>
  )
}
