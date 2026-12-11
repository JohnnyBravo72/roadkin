import { useState } from 'react'
import { Icon } from '../components/icons/Icon'
import { BIKE_TYPES, bikeTypeIcon } from '../features/garage/bikeTypes'
import { MapPicker } from '../features/map/MapPicker'
import type { LngLat } from '../features/map/mapStyle'
import './StyleCheck.css'

// Developer page (M0 task 2) for comparing the design system with prototype/index.html.
// Unlinked, outside the app shell, and deliberately NOT translated: the text below is sample
// copy for checking fonts (including the Latvian and Cyrillic glyph lines), not app UI.
// It is the one exception to "all user-facing text goes through i18next" (agreed in M0.4).
const TEXT = {
  eyebrow: 'Style check · M0.2',
  displayXl: 'Ride out tonight',
  displayL: 'Castle quests',
  displayM: 'Rider-friendly stops',
  bodyL: 'Post a ride-out with a destination and departure time so other riders can join.',
  body: 'Short, plain sentences. Calm body text under big condensed headings.',
  bodyS: 'Secondary text in muted paper for details and hints.',
  bodyXs: 'Small print, 12 px.',
  mono: '56.9496° N, 24.1052° E · 18:30 · +120 XP',
  primary: 'Post a ride-out',
  ghost: 'Browse rides',
  small: 'Join',
  chipsLabel: 'Pace',
  chips: ['Chill', 'Steady', 'Spirited', 'Learner-friendly'],
  cardEyebrow: 'Ride-out · Sat 10:00',
  cardTitle: 'Cape Kolka loop',
  cardBody: '212 km of coast road, coffee stop in Roja. Six riders going.',
  swatchesLabel: 'Colour tokens',
  glyphsLabel: 'Glyph check',
  bikesLabel: 'Bike types · filled (D66), for the team to review',
  bikesNote: 'As on the Ride button (20 px on orange) and in the Garage (32 px).',
  mapLabel: 'Map point picker · M5.1',
  mapNote: 'Downloaded only when opened. In the app it opens in a sheet (ride-outs from M5.2).',
  mapOpen: 'Open the map',
  mapTitle: 'Meeting point',
  mapPicked: 'Chosen point:',
  glyphsLv: 'Ātri, ērti, droši: ģimene, ķivere, ļaudis, ņirgāšanās, šoseja, žogs',
  glyphsRu: 'Поехали кататься',
} as const

const SWATCHES = [
  'night',
  'night-2',
  'night-3',
  'paper',
  'muted',
  'accent',
  'sos',
  'sos-text',
  'visor',
  'sun',
  'moss',
] as const

function StyleCheck() {
  const [pressed, setPressed] = useState<string>(TEXT.chips[1])
  const [mapOpen, setMapOpen] = useState(false)
  const [picked, setPicked] = useState<LngLat | null>(null)

  return (
    <main className="style-check wrap">
      <header className="sc-section">
        <span className="eyebrow">{TEXT.eyebrow}</span>
        <h1 className="h-xl">{TEXT.displayXl}</h1>
        <h2 className="h-l">{TEXT.displayL}</h2>
        <h3 className="h-m">{TEXT.displayM}</h3>
      </header>

      <section className="sc-section">
        <p className="sc-body-l">{TEXT.bodyL}</p>
        <p>{TEXT.body}</p>
        <p className="sc-body-s muted">{TEXT.bodyS}</p>
        <p className="sc-body-xs muted">{TEXT.bodyXs}</p>
        <p className="num sc-mono">{TEXT.mono}</p>
      </section>

      <section className="sc-section">
        <button type="button" className="btn btn-primary">
          {TEXT.primary}
        </button>
        <button type="button" className="btn btn-ghost">
          {TEXT.ghost}
        </button>
        <button type="button" className="btn btn-ghost btn-sm hit sc-btn-sm">
          {TEXT.small}
        </button>
      </section>

      <section className="sc-section">
        <span className="eyebrow">{TEXT.chipsLabel}</span>
        <div className="chips">
          {TEXT.chips.map((chip) => (
            <button
              key={chip}
              type="button"
              className="chip hit"
              aria-pressed={pressed === chip}
              onClick={() => setPressed(chip)}
            >
              {chip}
            </button>
          ))}
        </div>
      </section>

      <section className="sc-section">
        <article className="card sc-card">
          <span className="eyebrow">{TEXT.cardEyebrow}</span>
          <h3 className="h-m">{TEXT.cardTitle}</h3>
          <p className="muted">{TEXT.cardBody}</p>
        </article>
      </section>

      <section className="sc-section">
        <span className="eyebrow">{TEXT.swatchesLabel}</span>
        <ul className="sc-swatches">
          {SWATCHES.map((name) => (
            <li key={name}>
              <span className="sc-swatch" style={{ background: `var(--${name})` }} />
              <span className="num sc-swatch-name">--{name}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="sc-section" aria-label={TEXT.bikesLabel}>
        <span className="eyebrow">{TEXT.bikesLabel}</span>
        <p className="sc-body-s muted">{TEXT.bikesNote}</p>
        <ul className="sc-bikes">
          {BIKE_TYPES.map((type) => (
            <li key={type} className="sc-bike">
              <span className="sc-bike-bub">
                <Icon name={bikeTypeIcon(type)} />
              </span>
              <Icon name={bikeTypeIcon(type)} className="sc-bike-32" />
              <span className="num sc-swatch-name">{type}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="sc-section" aria-label={TEXT.mapLabel}>
        <span className="eyebrow">{TEXT.mapLabel}</span>
        <p className="sc-body-s muted">{TEXT.mapNote}</p>
        {mapOpen ? (
          <MapPicker title={TEXT.mapTitle} initial={picked} onConfirm={setPicked} />
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => setMapOpen(true)}>
            {TEXT.mapOpen}
          </button>
        )}
        {picked && (
          <p className="num sc-mono">
            {TEXT.mapPicked} {picked[1].toFixed(5)}, {picked[0].toFixed(5)}
          </p>
        )}
      </section>

      <section className="sc-section">
        <span className="eyebrow">{TEXT.glyphsLabel}</span>
        <p>{TEXT.glyphsLv}</p>
        <p className="h-m" lang="ru">
          {TEXT.glyphsRu}
        </p>
        <p lang="ru">{TEXT.glyphsRu}</p>
      </section>
    </main>
  )
}

export default StyleCheck
