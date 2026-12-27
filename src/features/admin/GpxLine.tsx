import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/icons/Icon'
import { useToast } from '../../components/toast/toastContext'
import type { KinApiResult } from '../../lib/api/kin'
import { useOnline } from '../../pwa/useOnline'
import { RouteMap } from '../map/RouteMap'
import { GPX_MAX_BYTES, readGpx, type GpxError } from './quests/gpx'

/**
 * A line from a GPX file any route planner writes, shown on the map: a quest's route (M9 task 3,
 * part 3b) and a library route's line (M12 task 3). The database works out its length.
 */
export function GpxLine({
  id,
  title,
  line,
  km,
  pins = [],
  editable,
  texts,
  save,
  onChanged,
  children,
}: {
  id: string
  title: string
  line: [number, number][] | null
  km: number | null
  /** Pins on the line, such as a quest's checkpoints. */
  pins?: [number, number][]
  editable: boolean
  texts: { empty: string; saved: string; note: string }
  save: (points: [number, number][]) => Promise<KinApiResult<null>>
  onChanged: () => void
  /** Another way to make the line, after the GPX button (a route: Draw on the map). */
  children?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GpxError | 'failed' | null>(null)

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    if (file.size > GPX_MAX_BYTES) return setError('gpxTooLarge')
    const read = readGpx(await file.text())
    if (!read.ok) return setError(read.error)
    setBusy(true)
    const result = await save(read.points)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(texts.saved)
    onChanged()
  }

  return (
    <section className="admin-section" aria-labelledby={`route-${id}`}>
      <h2 className="h-m" id={`route-${id}`}>
        {title}
      </h2>
      {line && line.length > 1 ? (
        <>
          <RouteMap line={line} pins={pins} label={title} />
          {km !== null ? (
            <p className="profile-note num">
              {t('garage.km', { km: km.toLocaleString(i18n.language) })}
            </p>
          ) : null}
        </>
      ) : (
        <p className="screen-note">{texts.empty}</p>
      )}
      {editable ? (
        <>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => input.current?.click()}
          >
            {t(line ? 'admin.quests.replaceGpx' : 'admin.quests.addGpx')}
          </button>
          <input
            ref={input}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            hidden
            aria-label={t('admin.quests.addGpx')}
            onChange={(event) => void choose(event)}
          />
        </>
      ) : null}
      {children}
      <p className="profile-note">{texts.note}</p>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
    </section>
  )
}
