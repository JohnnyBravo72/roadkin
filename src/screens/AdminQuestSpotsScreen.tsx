import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminQuestPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { StaffOnly } from '../features/admin/StaffOnly'
import { inBaltics, type MapPoint } from '../features/map/points'
import { PointsMap } from '../features/map/PointsMap'
import { adminCheckpoints, adminQuest, MAX_SPOTS, saveQuestSpots } from '../lib/api/quests'
import { useOnline } from '../pwa/useOnline'
import '../features/admin/Admin.css'

/**
 * Admin › Quests › a quest › Mark spots on the map (project owner, 27 Dec 2026): all its
 * checkpoints on one map, several added in one go and saved together. Names and photo rules come
 * after, on each checkpoint's own page. Drafts only: a published quest keeps its places.
 */
export default function AdminQuestSpotsScreen() {
  const { t } = useTranslation()
  const { questId = '' } = useParams()
  return (
    <SubScreen
      title={t('admin.quests.spots.title')}
      eyebrow={t('admin.quests.title')}
      fallback={adminQuestPath(questId)}
    >
      <StaffOnly adminOnly>
        <Spots key={questId} questId={questId} />
      </StaffOnly>
    </SubScreen>
  )
}

function Spots({ questId }: { questId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [state, setState] = useState<'loading' | 'error' | 'closed' | 'ready'>('loading')
  const [points, setPoints] = useState<MapPoint[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'cpOutside' | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    void Promise.all([adminQuest(questId), adminCheckpoints(questId)]).then(([quest, list]) => {
      if (!current) return
      if (!quest.ok || !list.ok || !quest.value) return setState('error')
      if (quest.value.status !== 'draft') return setState('closed')
      setPoints(list.value.map((c) => ({ id: c.id, at: [c.lng, c.lat] })))
      setState('ready')
    })
    return () => {
      current = false
    }
  }, [questId])

  async function save() {
    if (!points.every((point) => inBaltics(point.at))) return setError('cpOutside')
    setBusy(true)
    setError(null)
    const result = await saveQuestSpots(questId, points)
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.quests.spots.saved'))
    void navigate(adminQuestPath(questId), { replace: true })
  }

  if (state !== 'ready') {
    return (
      <p className="screen-note" aria-busy={state === 'loading'}>
        {t(
          state === 'loading'
            ? 'admin.loading'
            : state === 'closed'
              ? 'admin.quests.spots.closed'
              : 'admin.failed',
        )}
      </p>
    )
  }
  return (
    <>
      <PointsMap
        points={points}
        onChange={setPoints}
        max={MAX_SPOTS}
        how={t('admin.quests.spots.how')}
      />
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.errors.${error}`)}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        onClick={() => void save()}
      >
        {t('admin.quests.spots.save')}
      </button>
    </>
  )
}
