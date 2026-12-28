import type { ReactNode } from 'react'

export type ArtName =
  | 'cafe'
  | 'bed'
  | 'school'
  | 'instructor'
  | 'shop'
  | 'key'
  | 'wrench'
  | 'tow'
  | 'sign'
  | 'flag'
  | 'route'
  | 'trophy'
  | 'medal'
  | 'riders'
  | 'duel'

/** The Map's own dots: food green, garages gold, the rest cyan or paper (DESIGN.md §2). */
export type ArtTone = 'moss' | 'sun' | 'visor' | 'paper'

export const TONES: Record<ArtName, ArtTone> = {
  cafe: 'moss',
  bed: 'visor',
  school: 'sun',
  instructor: 'paper',
  shop: 'sun',
  key: 'visor',
  wrench: 'sun',
  tow: 'paper',
  sign: 'visor',
  flag: 'visor',
  route: 'visor',
  trophy: 'sun',
  medal: 'sun',
  riders: 'paper',
  duel: 'sun',
}

/** Pitstop's eight categories by their slug; one an admin adds later gets the signpost. */
const CATEGORIES: Record<string, ArtName> = {
  eat: 'cafe',
  stay: 'bed',
  school: 'school',
  instructor: 'instructor',
  shop: 'shop',
  rent: 'key',
  service: 'wrench',
  tow: 'tow',
}
export const categoryArt = (slug: string): ArtName =>
  Object.hasOwn(CATEGORIES, slug) ? CATEGORIES[slug]! : 'sign'

const wheel = (x: number, r = 9) => (
  <>
    <circle cx={x} cy={100 - r} r={r} />
    <circle className="is-full" cx={x} cy={100 - r} r={2} />
  </>
)
const cone = (x: number, h: number) => (
  <>
    <path className="is-full" d={`M${x - h * 0.32} 99 L${x} ${100 - h} L${x + h * 0.32} 99 Z`} />
    <path className="is-band" d={`M${x - h * 0.2} ${100 - h * 0.42} H${x + h * 0.2}`} />
    <path d={`M${x - h * 0.42} 100 H${x + h * 0.42}`} />
  </>
)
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
  // A roadside café's cup on its table.
  cafe: (
    <>
      <path d="M84 84 H156 M120 84 V100 M106 100 H134" />
      <path d="M98 54 H138 V68 Q138 80 126 80 H110 Q98 80 98 68 Z" />
      <path className="is-open" d="M138 58 H143 Q150 58 150 65 Q150 72 143 72 H137" />
      <path
        className="is-open"
        d="M108 46 Q104 41 108 36 T108 27 M118 46 Q114 41 118 36 T118 27 M128 46 Q124 41 128 36 T128 27"
      />
    </>
  ),
  // A made bed under the moon.
  bed: (
    <>
      <path className="is-full" d="M152 28 A13 13 0 1 0 164 46 A11 11 0 0 1 152 28 Z" />
      <path d="M76 56 V100 M76 90 H160 M160 74 V100" />
      <path d="M76 74 H148 Q160 74 160 86 V90 H76 Z" />
      <path d="M81 64 H97 Q101 64 101 68 V74 H81 Z" />
      <path d="M112 74 V90" />
    </>
  ),
  // The school house with its flag, and an open door.
  school: (
    <>
      <path d="M120 44 V26 H134 L130 31 L134 36 H120" />
      <path d="M72 66 H168 V100 H72 Z" />
      <path d="M98 100 V60 L120 44 L142 60 V100 Z" />
      <circle className="is-full" cx={120} cy={62} r={4} />
      <path d="M112 100 V80 H128 V100" />
      <path d="M80 76 H90 V87 H80 Z M150 76 H160 V87 H150 Z" />
    </>
  ),
  // An instructor showing the way through the cones.
  instructor: (
    <>
      {helmet(94, 38, 0.72)}
      <path d="M84 56 H104 V78 H84 Z" />
      <path d="M88 78 V100 M100 78 V100 M104 60 L122 54 M84 60 L77 76" />
      {cone(130, 26)}
      {cone(152, 20)}
      {cone(170, 14)}
    </>
  ),
  // A shop front with its awning.
  shop: (
    <>
      <path d="M80 58 H160 V100 H80 Z" />
      <path d="M82 36 H158 L166 54 H74 Z" />
      <path className="is-full" d="M101 36 H120 V54 H97 Z M139 36 H158 L166 54 H143 Z" />
      <path d="M74 54 Q80 64 86 54 Q92 64 97 54 Q103 64 109 54 Q115 64 120 54 Q126 64 132 54 Q138 64 143 54 Q149 64 155 54 Q160 64 166 54" />
      <path d="M88 70 H124 V90 H88 Z M134 100 V70 H150 V100" />
      {helmet(106, 81, 0.42)}
    </>
  ),
  // A key with its tag.
  key: (
    <>
      <path d="M108 60 H168 V70 H162 V78 H154 V70 H146 V75 H138 V70 H108 Z" />
      <circle cx={95} cy={65} r={18} />
      <circle cx={90} cy={65} r={5} />
      <path className="is-open" d="M86 65 Q74 74 78 84" />
      <path className="is-full" d="M74 82 L84 84 L81 100 L71 98 Z" />
    </>
  ),
  // A wrench and a nut.
  wrench: (
    <>
      <path d="M146 34 L158 27 L170 34 V48 L158 55 L146 48 Z" />
      <circle className="is-full" cx={158} cy={41} r={5} />
      <path d="M122 60 L163 86 Q169 90 165 96 Q161 101 155 97 L114 71 Q102 78 92 71 Q82 64 85 51 L96 61 L108 58 L111 47 L100 37 Q113 33 121 43 Q126 51 122 60 Z" />
    </>
  ),
  // A tow truck with its boom and hook.
  tow: (
    <>
      <path d="M72 76 H136 V92 H72 Z" />
      <path d="M136 58 H154 L168 74 V92 H136 Z" />
      <path className="is-full" d="M142 63 H152 L160 74 H142 Z" />
      <path d="M122 76 L84 44 M106 76 L98 56 M84 44 V56" />
      <path className="is-open" d="M84 56 Q90 58 88 63 Q84 67 80 62" />
      <path className="is-full" d="M142 58 V53 H150 V58 Z" />
      {wheel(90)}
      {wheel(150)}
    </>
  ),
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
