import type { ReactNode } from 'react'

export type ArtName = 'sign' | 'flag' | 'route' | 'trophy' | 'medal' | 'riders' | 'duel'

/** The Map's own dots: food green, garages gold, the rest cyan or paper (DESIGN.md §2). */
export type ArtTone = 'moss' | 'sun' | 'visor' | 'paper'

export const TONES: Record<ArtName, ArtTone> = {
  sign: 'visor',
  flag: 'visor',
  route: 'visor',
  trophy: 'sun',
  medal: 'sun',
  riders: 'paper',
  duel: 'sun',
}

const helmet = (x: number, y: number, s: number) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-16 12 V0 A16 16 0 0 1 16 0 V12 Q16 16 12 16 H-12 Q-16 16 -16 12 Z" />
    <path className="is-full" d="M-2 -2 H16 V7 H2 Q-2 7 -2 3 Z" />
  </g>
)

/**
 * One simple drawing each, on a 240 × 120 sheet with the ground at y = 100, inside x 65–175 and
 * y 26–100, so any crop keeps it whole. Shapes are filled with the night, so no hill shows through.
 */
export const DRAWINGS: Record<ArtName, ReactNode> = {
  // A signpost: a category without a drawing of its own.
  sign: (
    <>
      <path d="M120 28 V100 M110 100 H130" />
      <path d="M94 36 H146 L156 45 L146 54 H94 Z" />
      <path d="M146 60 H96 L86 69 L96 78 H146 Z" />
      <path d="M104 45 H136 M106 69 H136" />
    </>
  ),
  // A quest's flag on its hill.
  flag: (
    <>
      <path d="M72 100 Q96 72 120 72 T168 100 Z" />
      <path d="M116 74 V28" />
      <path d="M116 30 H152 V54 H116 Z" />
      <path
        className="is-full"
        d="M116 30 H128 V38 H116 Z M140 30 H152 V38 H140 Z M128 38 H140 V46 H128 Z M116 46 H128 V54 H116 Z M140 46 H152 V54 H140 Z"
      />
    </>
  ),
  // A winding road to a pin.
  route: (
    <>
      <path className="is-road" d="M80 98 C 130 98, 150 84, 118 80 S 106 64, 146 62" />
      <path className="is-open is-dashed" d="M80 98 C 130 98, 150 84, 118 80 S 106 64, 146 62" />
      <path d="M146 62 Q132 46 132 40 A14 14 0 0 1 160 40 Q160 46 146 62 Z" />
      <circle className="is-full" cx={146} cy={40} r={5} />
    </>
  ),
  trophy: (
    <>
      <path className="is-open" d="M100 38 H88 Q88 58 104 60 M140 38 H152 Q152 58 136 60" />
      <path d="M100 30 H140 V50 Q140 70 120 70 Q100 70 100 50 Z" />
      <path d="M120 70 V84 M106 84 H134 V100 H106 Z" />
      <path
        className="is-full"
        d="M120 38 L123 46 L131 46 L125 51 L127 59 L120 54 L113 59 L115 51 L109 46 L117 46 Z"
      />
    </>
  ),
  medal: (
    <>
      <path d="M100 26 H114 L122 50 H112 Z M140 26 H126 L118 50 H128 Z" />
      <circle cx={120} cy={74} r={24} />
      <path
        className="is-full"
        d="M120 60 L124 70 L135 70 L126 77 L129 88 L120 81 L111 88 L114 77 L105 70 L116 70 Z"
      />
    </>
  ),
  // Three riders side by side.
  riders: (
    <>
      <path d="M74 100 Q74 80 90 80 Q106 80 106 100 Z M134 100 Q134 80 150 80 Q166 80 166 100 Z" />
      {helmet(90, 62, 0.8)}
      {helmet(150, 62, 0.8)}
      <path d="M98 100 Q98 72 120 72 Q142 72 142 100 Z" />
      {helmet(120, 48, 1.1)}
    </>
  ),
  // Two flags crossed: a challenge.
  duel: (
    <>
      <path d="M96 100 L146 32 M144 100 L94 32" />
      <path d="M146 32 L172 46 L158 66 L132 52 Z" />
      <path className="is-full" d="M94 32 L68 46 L82 66 L108 52 Z" />
    </>
  ),
}
