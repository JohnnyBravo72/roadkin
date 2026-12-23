import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { ThemeForm } from '../features/admin/quests/ThemeForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminQuestTheme, type QuestTheme } from '../lib/api/quests'
import '../features/admin/Admin.css'

/** Admin › Quests › a theme, or a new one (M9 task 3). Admins only. */
export default function AdminQuestThemeScreen() {
  const { t } = useTranslation()
  const { themeId = 'new' } = useParams()
  const isNew = themeId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.quests.newTheme' : 'admin.quests.editTheme')}
      eyebrow={t('admin.quests.title')}
      fallback={paths.adminQuests}
    >
      <StaffOnly adminOnly>
        <ThemeEditor key={themeId} id={isNew ? null : themeId} />
      </StaffOnly>
    </SubScreen>
  )
}

function ThemeEditor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; theme: QuestTheme | null }
  >(id ? { status: 'loading' } : { status: 'ready', theme: null })

  useEffect(() => {
    if (!id) return
    let current = true
    void adminQuestTheme(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', theme: result.value } : { status: 'error' })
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
  if (state.status === 'error' || (id && !state.theme)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.quests.missingTheme')}
      </p>
    )
  }
  return (
    <ThemeForm
      theme={state.theme}
      onSaved={() => void navigate(paths.adminQuests, { replace: true })}
    />
  )
}
