import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminRoutePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { StaffOnly } from '../features/admin/StaffOnly'
import { inBaltics, type MapPoint } from '../features/map/points'
import { PointsMap } from '../features/map/PointsMap'
import { adminRoute, saveRouteLine } from '../lib/api/routes'
import { useOnline } from '../pwa/useOnline'
import '../features/admin/Admin.css'

/** Points drawn by hand, at most: enough for a long route, few enough to drag on a phone. */
const MAX_POINTS = 150

/**
 * Admin › Routes › a route › Draw on the map (D89): its line by marking points, joined by straight
 * lines, for a route without a GPX file. A line drawn before opens with its points; one from a GPX
 * file has too many to move by hand, so drawing starts a new line and saving replaces it.
 */
export default function AdminRouteDrawScreen() {
  const { t } = useTranslation()
  const { routeId = '' } = useParams()
  return (
    <SubScreen
      title={t('admin.routes.draw.title')}
      eyebrow={t('admin.routes.title')}
      fallback={adminRoutePath(routeId)}
    >
      <StaffOnly adminOnly>
        <Draw key={routeId} routeId={routeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function Draw({ routeId }: { routeId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading')
  const [replaces, setReplaces] = useState(false)
  const [points, setPoints] = useState<MapPoint[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<'cpOutside' | 'failed' | null>(null)

  useEffect(() => {
    let current = true
    void adminRoute(routeId).then((result) => {
      if (!current) return
      if (!result.ok || !result.value) return setState('error')
      const line = result.value.routeLine ?? []
      const byHand = line.length <= MAX_POINTS
      setReplaces(!byHand)
      setPoints(byHand ? line.map((at) => ({ at })) : [])
      setState('ready')
    })
    return () => {
      current = false
    }
  }, [routeId])

  async function save() {
    if (!points.every((point) => inBaltics(point.at))) return setError('cpOutside')
    setBusy(true)
    setError(null)
    const result = await saveRouteLine(
      routeId,
      points.map((point) => point.at),
    )
    setBusy(false)
    if (!result.ok) return setError('failed')
    toast(t('admin.routes.lineSaved'))
    void navigate(adminRoutePath(routeId), { replace: true })
  }

  if (state !== 'ready') {
    return (
      <p className="screen-note" aria-busy={state === 'loading'}>
        {t(state === 'loading' ? 'admin.loading' : 'admin.failed')}
      </p>
    )
  }
  return (
    <>
      {replaces ? (
        <p className="form-msg" role="status">
          <Icon name="info" />
          {t('admin.routes.draw.replaces')}
        </p>
      ) : null}
      <PointsMap
        points={points}
        onChange={setPoints}
        max={MAX_POINTS}
        how={t('admin.routes.draw.how')}
        connect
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
        disabled={busy || !online || points.length < 2}
        onClick={() => void save()}
      >
        {t('admin.routes.draw.save')}
      </button>
    </>
  )
}
