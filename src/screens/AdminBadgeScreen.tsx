import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { BadgeForm } from '../features/admin/badges/BadgeForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminBadge, type Badge } from '../lib/api/badges'
import '../features/admin/Admin.css'

/** Admin › Badges › a badge, or a new one (M11 task 1). Admins only. */
export default function AdminBadgeScreen() {
  const { t } = useTranslation()
  const { badgeId = 'new' } = useParams()
  const isNew = badgeId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.badges.newBadge' : 'admin.badges.editBadge')}
      eyebrow={t('admin.badges.title')}
      fallback={paths.adminBadges}
    >
      <StaffOnly adminOnly>
        <BadgeEditor key={badgeId} id={isNew ? null : badgeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function BadgeEditor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; badge: Badge | null }
  >(id ? { status: 'loading' } : { status: 'ready', badge: null })

  useEffect(() => {
    if (!id) return
    let current = true
    void adminBadge(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', badge: result.value } : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [id])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (state.status === 'error' || (id && !state.badge)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.badges.missing')}
      </p>
    )
  }
  const back = () => void navigate(paths.adminBadges, { replace: true })
  return <BadgeForm badge={state.badge} onSaved={back} onDeleted={back} />
}
