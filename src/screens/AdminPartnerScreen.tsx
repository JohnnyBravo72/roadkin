import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { PartnerForm } from '../features/admin/partners/PartnerForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminPartner, type Partner } from '../lib/api/partners'
import '../features/admin/Admin.css'

/** Admin › Partners › one partner, or a new one (/admin/partners/new). Admins only (M9 task 1). */
export default function AdminPartnerScreen() {
  const { t } = useTranslation()
  const { partnerId = 'new' } = useParams()
  const isNew = partnerId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.partners.new' : 'admin.partners.edit')}
      eyebrow={t('admin.partners.title')}
      fallback={paths.adminPartners}
    >
      <StaffOnly adminOnly>
        <PartnerEditor key={partnerId} id={isNew ? null : partnerId} />
      </StaffOnly>
    </SubScreen>
  )
}

function PartnerEditor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; partner: Partner | null }
  >(id ? { status: 'loading' } : { status: 'ready', partner: null })

  useEffect(() => {
    if (!id) return
    let current = true
    void adminPartner(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', partner: result.value } : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [id])

  const back = () => void navigate(paths.adminPartners, { replace: true })
  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (state.status === 'error' || (id && !state.partner)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.partners.missing')}
      </p>
    )
  }
  return <PartnerForm partner={state.partner} onSaved={back} onDeleted={back} />
}
