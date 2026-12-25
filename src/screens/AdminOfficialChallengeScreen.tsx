import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { OfficialForm } from '../features/admin/official/OfficialForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminOfficialChallenge, type OfficialChallenge } from '../lib/api/officialChallenges'
import '../features/admin/Admin.css'

/** Admin › Challenges › one official challenge, or a new one (M11 task 3). Admins only. */
export default function AdminOfficialChallengeScreen() {
  const { t } = useTranslation()
  const { challengeId = 'new' } = useParams()
  const isNew = challengeId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.official.new' : 'admin.official.edit')}
      eyebrow={t('admin.official.title')}
      fallback={paths.adminOfficial}
    >
      <StaffOnly adminOnly>
        <Editor key={challengeId} id={isNew ? null : challengeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function Editor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ready'; challenge: OfficialChallenge | null }
  >(id ? { status: 'loading' } : { status: 'ready', challenge: null })

  useEffect(() => {
    if (!id) return
    let current = true
    void adminOfficialChallenge(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', challenge: result.value } : { status: 'error' })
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
  if (state.status === 'error' || (id && !state.challenge)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.official.missing')}
      </p>
    )
  }
  return (
    <OfficialForm
      challenge={state.challenge}
      onDone={() => void navigate(paths.adminOfficial, { replace: true })}
    />
  )
}
