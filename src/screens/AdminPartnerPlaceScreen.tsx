import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminPartnerPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { PlaceForm } from '../features/admin/partners/PlaceForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminPartnerPlace, type PartnerPlace } from '../lib/api/partners'
import '../features/admin/Admin.css'

/** Admin › Partners › a partner › one place, or a new one. Admins only (M9 task 1, part 2b). */
export default function AdminPartnerPlaceScreen() {
  const { t } = useTranslation()
  const { partnerId = '', placeId = 'new' } = useParams()
  const isNew = placeId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.places.new' : 'admin.places.edit')}
      eyebrow={t('admin.partners.title')}
      fallback={partnerId ? adminPartnerPath(partnerId) : paths.adminPartners}
    >
      <StaffOnly adminOnly>
        <PlaceEditor key={placeId} partnerId={partnerId} id={isNew ? null : placeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function PlaceEditor({ partnerId, id }: { partnerId: string; id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; place: PartnerPlace | null }
  >(id ? { status: 'loading' } : { status: 'ready', place: null })

  useEffect(() => {
    if (!id) return
    let current = true
    void adminPartnerPlace(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', place: result.value } : { status: 'error' })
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
  if (state.status === 'error' || (id && !state.place)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.places.missing')}
      </p>
    )
  }
  return (
    <PlaceForm
      partnerId={partnerId}
      place={state.place}
      onDone={() => void navigate(adminPartnerPath(partnerId), { replace: true })}
    />
  )
}
