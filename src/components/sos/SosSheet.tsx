import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BreakdownHelp } from '../../features/sos/BreakdownHelp'
import { medicalInfo } from '../../features/sos/medical'
import { RequestHelp } from '../../features/sos/RequestHelp'
import { TextContacts } from '../../features/contacts/TextContacts'
import {
  useSosPosition,
  type SosPosition,
  type SosPositionState,
} from '../../features/sos/useSosPosition'
import { plusCode } from '../../lib/geo/plusCode'
import { Icon } from '../icons/Icon'

const CATEGORIES = ['accident', 'breakdown', 'outOfFuel', 'other'] as const
type Category = (typeof CATEGORIES)[number]

/**
 * The SOS sheet (RK-003, RK-200, RK-088, RK-211; DESIGN.md §4, D51). Call 112 is always first and
 * always there: large and red unless the rider says nobody is hurt, as with a breakdown or an empty
 * tank, where help wording takes over. RoadKin never claims to replace emergency services.
 *
 * Request help (M6 task 6) sends it to the friends the rider picked; everything else here works
 * without a network and without an account, and nothing else in it is stored or sent. A breakdown
 * also lists Bike evacuation and the nearest bike service (M12 task 2, RK-237), when they load.
 */
export function SosSheet() {
  const { t } = useTranslation()
  const [category, setCategory] = useState<Category | null>(null)
  const [hurt, setHurt] = useState<boolean | null>(null)
  const { state: where, locate } = useSosPosition()

  // Until the rider says otherwise, someone may be hurt.
  const calm =
    category === 'breakdown' || category === 'outOfFuel' || (category === 'other' && hurt === false)

  return (
    <div className="wrap sos-sheet">
      <span className="eyebrow sos-sheet__eyebrow">{t('sos.eyebrow')}</span>
      <h2 className="h-l">{t('sos.title')}</h2>
      <a className={calm ? 'btn sos-call sos-call--calm' : 'btn btn-sos sos-call'} href="tel:112">
        <Icon name="sos" />
        {t('sos.call112')}
      </a>
      <p className="sos-sheet__text">{t(calm ? 'sos.calmText' : 'sos.urgentText')}</p>

      <Where state={where} locate={locate} />

      <section className="sos-part" aria-labelledby="sos-what">
        <h3 className="eyebrow" id="sos-what">
          {t('sos.what.title')}
        </h3>
        <div className="sos-choices" role="group" aria-labelledby="sos-what">
          {CATEGORIES.map((value) => (
            <button
              key={value}
              type="button"
              className="sos-choice"
              aria-pressed={category === value}
              onClick={() => {
                setCategory(value)
                setHurt(null)
              }}
            >
              {t(`sos.what.${value}`)}
            </button>
          ))}
        </div>
        {category === 'other' ? (
          <div className="sos-hurt" role="group" aria-labelledby="sos-hurt">
            <span id="sos-hurt">{t('sos.hurt.question')}</span>
            {([true, false] as const).map((value) => (
              <button
                key={String(value)}
                type="button"
                className="sos-choice"
                aria-pressed={hurt === value}
                onClick={() => setHurt(value)}
              >
                {t(value ? 'sos.hurt.yes' : 'sos.hurt.no')}
              </button>
            ))}
          </div>
        ) : null}
        <RequestHelp
          category={category}
          someoneHurt={category === 'accident' || hurt === true}
          calm={calm}
          position={where.status === 'found' ? where.position : null}
        />
      </section>

      {category === 'breakdown' ? (
        <BreakdownHelp position={where.status === 'found' ? where.position : null} />
      ) : null}

      <TextContacts
        what={category ?? 'other'}
        position={where.status === 'found' ? where.position : null}
      />

      <ForHelpers />

      <p className="sos-sheet__note">
        <strong>{t('sos.noteStrong')}</strong> {t('sos.note')}
      </p>
    </div>
  )
}

/** 1. Where: the position to read out or show, kept up to date while the sheet is open. */
function Where({ state, locate }: { state: SosPositionState; locate: () => void }) {
  const { t } = useTranslation()

  return (
    <section className="card sos-where" aria-labelledby="sos-where">
      <h3 className="eyebrow" id="sos-where">
        {t('sos.where.title')}
      </h3>
      {state.status === 'found' ? (
        <Found position={state.position} />
      ) : state.status === 'ask' ? (
        <button type="button" className="btn btn-ghost" onClick={locate}>
          <Icon name="locate" />
          {t('sos.where.show')}
        </button>
      ) : (
        <p aria-live="polite" aria-busy={state.status === 'locating'}>
          {t(`sos.where.${state.status}`)}
        </p>
      )}
    </section>
  )
}

function Found({ position }: { position: SosPosition }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState<boolean | null>(null)
  const point = `${position.lat.toFixed(5)}, ${position.lng.toFixed(5)}`
  const code = plusCode(position.lat, position.lng)

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${point}\nPlus Code: ${code}`)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <p className="sos-where__point">{point}</p>
      <p className="sos-where__code">
        {t('sos.where.plusCode')} <b>{code}</b>
      </p>
      <p className="sos-where__accuracy">
        {t('sos.where.accuracy', { meters: Math.max(1, Math.round(position.accuracyM)) })}
      </p>
      <button type="button" className="btn btn-ghost" onClick={() => void copy()}>
        <Icon name="copy" />
        {t('sos.where.copy')}
      </button>
      <p className="sos-where__copied" role="status">
        {copied === null ? '' : t(copied ? 'sos.where.copied' : 'sos.where.copyFailed')}
      </p>
    </>
  )
}

/** For whoever helps: what the rider keeps on this phone (D35). Nothing kept, nothing shown. */
function ForHelpers() {
  const { t } = useTranslation()
  const [{ bloodType, notes }] = useState(medicalInfo)
  if (!bloodType && !notes) return null

  return (
    <section className="card sos-where" aria-labelledby="sos-helpers">
      <h3 className="eyebrow" id="sos-helpers">
        {t('sos.helpers.title')}
      </h3>
      {bloodType ? (
        <p>
          {t('sos.helpers.bloodType')} <b className="sos-blood">{bloodType}</b>
        </p>
      ) : null}
      {notes ? <p className="sos-medical-notes">{notes}</p> : null}
      <p className="sos-where__accuracy">{t('sos.helpers.onlyHere')}</p>
    </section>
  )
}
