import { DRAWINGS, TONES, type ArtName } from './drawings'
import './Art.css'

/**
 * Artwork where there is no photo (visual refresh, 28 Dec 2026): one simple drawing on the ground
 * line, two hills behind it, in the design tokens' colours. Decorative; nothing to load. It always
 * has a box of its own: no text ever goes on top of it.
 */
export function Art({ name }: { name: ArtName }) {
  return (
    <span className={`art is-${TONES[name]}`} data-art={name} aria-hidden="true">
      <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMax slice" focusable="false">
        <g className="art__hills">
          <path d="M-60 86 Q0 44 62 74 T170 62 T320 82" />
          <path d="M-60 96 Q30 70 100 90 T230 80 T320 96" />
        </g>
        <path className="art__ground" d="M-60 100 H320" />
        <g className="art__drawing">{DRAWINGS[name]}</g>
      </svg>
    </span>
  )
}
