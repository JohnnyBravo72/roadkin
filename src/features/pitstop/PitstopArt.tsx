import eat from '../../assets/pitstop/eat.webp'
import instructor from '../../assets/pitstop/instructor.webp'
import rent from '../../assets/pitstop/rent.webp'
import school from '../../assets/pitstop/school.webp'
import service from '../../assets/pitstop/service.webp'
import shop from '../../assets/pitstop/shop.webp'
import stay from '../../assets/pitstop/stay.webp'
import tow from '../../assets/pitstop/tow.webp'
import './PitstopArt.css'

/** The project owner's drawings by category (29 Dec 2026); scripts/pitstop-art.ts makes the files. */
const FILES: Record<string, string> = { eat, stay, school, instructor, shop, rent, service, tow }

/**
 * A Pitstop category's drawing, twice as wide as high and as wide as what
 * holds it, on nothing but what is behind it: what it cuts off lies on that edge. One an admin adds
 * later gets the signpost, in the same style. Decoration: screen readers skip it.
 */
export function PitstopArt({ slug }: { slug: string }) {
  const file = Object.hasOwn(FILES, slug) ? FILES[slug] : undefined
  return (
    <span className="pitstop-art" data-art={file ? slug : 'signpost'} aria-hidden="true">
      {file ? <img src={file} alt="" width={1120} height={560} /> : <Signpost />}
    </span>
  )
}

/** Dots that grow towards the lower edge: the drawings' printed shade. */
function shade(x: number, y: number, columns: number, rows: number) {
  return Array.from({ length: columns * rows }, (_, i) => {
    const row = Math.floor(i / columns)
    return (
      <circle
        key={i}
        cx={x + (i % columns) * 9 + (row % 2) * 4.5}
        cy={y + row * 7}
        r={1 + ((row + 1) / rows) * 2.6}
      />
    )
  })
}

function Signpost() {
  return (
    <svg viewBox="40 -8 580 290" focusable="false">
      <path d="M312 14 Q330 2 348 14 V284 H312 Z" />
      <path d="M176 36 H452 L506 80 L452 124 H176 Z" />
      <path d="M484 146 H208 L154 190 L208 234 H484 Z" />
      <g className="pitstop-art__cut">
        <path d="M188 48 H448 L487 80 L448 112 H188 Z" />
        <path d="M472 158 H212 L173 190 L212 222 H472 Z" />
        <path d="M214 80 H424 M404 62 L426 80 L404 98" />
        <path d="M446 190 H236 M256 172 L234 190 L256 208" />
      </g>
      <g className="pitstop-art__night">
        {shade(196, 98, 27, 2)}
        {shade(222, 208, 27, 2)}
        {shade(316, 244, 3, 6)}
      </g>
      <g opacity="0.7">{shade(520, 30, 9, 5)}</g>
      <path d="M96 276 H564 L556 284 H88 Z" />
    </svg>
  )
}

/** The chequered flag, waving: five by three. */
const FLAG = Array.from({ length: 15 }, (_, i) => i)
  .filter((i) => i % 2 === 0)
  .map((i) => {
    const at = (u: number, v: number) =>
      `${(596 + u * 19 - v * 3).toFixed(1)} ${(32 + v * 18 + u + Math.sin((u / 5) * Math.PI * 2) * 5).toFixed(1)}`
    const [u, v] = [i % 5, Math.floor(i / 5)]
    return `M${at(u, v)} L${at(u + 0.5, v)} L${at(u + 1, v)} L${at(u + 1, v + 1)} L${at(u + 0.5, v + 1)} L${at(u, v + 1)} Z`
  })
  .join(' ')

/** Nobody in Top yet: a dashed route from a pin to the finish flag. */
export function FinishRoute() {
  return (
    <svg className="finish-route" viewBox="36 14 672 262" aria-hidden="true" focusable="false">
      <path
        className="finish-route__way"
        d="M106 238 C150 222 190 238 230 250 S342 278 364 242 S330 192 288 184 S222 150 240 122 S322 80 374 100 S440 150 482 164 S548 166 564 148"
      />
      <path d="M82 236 C70 212 56 204 56 184 A26 26 0 0 1 108 184 C108 204 94 212 82 236 Z M82 172 A12 12 0 1 0 82 196 A12 12 0 1 0 82 172 Z" />
      <circle cx={82} cy={250} r={11} />
      <path className="finish-route__pole" d="M582 122 L596 32" />
      <path d={FLAG} />
      <path className="finish-route__edge" d={FLAG} />
      <circle className="finish-route__end" cx={580} cy={132} r={21} />
    </svg>
  )
}
