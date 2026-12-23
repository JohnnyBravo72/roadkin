import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import { saveQuestRoute, type Quest } from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'
import { RouteMap } from '../../map/RouteMap'
import { GPX_MAX_BYTES, readGpx, type GpxError } from './gpx'

/**
 * A quest's route (M9 task 3, part 3b): from a GPX file any route planner writes, shown on the
 * map. A draft's route may be replaced; a published quest keeps its own.
 */
export function QuestRoute({
  quest,
  pins,
  onChanged,
}: {
  quest: Quest
  /** The checkpoints, as pins on the route. */
  pins: [number, number][]
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<GpxError | 'failed' | null>(null)
  const draft = quest.status === 'draft'

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    if (file.size > GPX_MAX_BYTES) return setError('gpxTooLarge')
    const read = readGpx(await file.text())
    if (!read.ok) return setError(read.error)
    setBusy(true)
    const result = await saveQuestRoute(quest.id, read.points)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.routeSaved'))
    onChanged()
  }

  return (
    <section className="admin-section" aria-labelledby={`route-${quest.id}`}>
      <h2 className="h-m" id={`route-${quest.id}`}>
        {t('admin.quests.route')}
      </h2>
      {quest.routeLine && quest.routeLine.length > 1 ? (
        <>
          <RouteMap line={quest.routeLine} pins={pins} label={t('admin.quests.route')} />
          {quest.routeKm !== null ? (
            <p className="profile-note num">
              {t('garage.km', { km: quest.routeKm.toLocaleString(i18n.language) })}
            </p>
          ) : null}
        </>
      ) : (
        <p className="screen-note">{t('admin.quests.noRoute')}</p>
      )}
      {draft ? (
        <>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => input.current?.click()}
          >
            {t(quest.routeLine ? 'admin.quests.replaceGpx' : 'admin.quests.addGpx')}
          </button>
          <input
            ref={input}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            hidden
            aria-label={t('admin.quests.addGpx')}
            onChange={(event) => void choose(event)}
          />
          <p className="profile-note">{t('admin.quests.gpxNote')}</p>
        </>
      ) : (
        <p className="profile-note">{t('admin.quests.routeKept')}</p>
      )}
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
    </section>
  )
}
