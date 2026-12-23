import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminQuestPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { CheckpointForm } from '../features/admin/quests/CheckpointForm'
import { StaffOnly } from '../features/admin/StaffOnly'
import { adminCheckpoints, adminQuest, type Checkpoint, type Quest } from '../lib/api/quests'
import '../features/admin/Admin.css'

/** Admin › Quests › a quest › one checkpoint, or a new one (M9 task 3, part 3c). Admins only. */
export default function AdminQuestCheckpointScreen() {
  const { t } = useTranslation()
  const { questId = '', checkpointId = 'new' } = useParams()
  const isNew = checkpointId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.quests.newCheckpoint' : 'admin.quests.editCheckpoint')}
      eyebrow={t('admin.quests.title')}
      fallback={questId ? adminQuestPath(questId) : paths.adminQuests}
    >
      <StaffOnly adminOnly>
        <CheckpointEditor key={checkpointId} questId={questId} id={isNew ? null : checkpointId} />
      </StaffOnly>
    </SubScreen>
  )
}

function CheckpointEditor({ questId, id }: { questId: string; id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ready'; quest: Quest | null; checkpoints: Checkpoint[] }
  >({ status: 'loading' })

  useEffect(() => {
    let current = true
    void Promise.all([adminQuest(questId), adminCheckpoints(questId)]).then(([quest, list]) => {
      if (!current) return
      setState(
        quest.ok && list.ok
          ? { status: 'ready', quest: quest.value, checkpoints: list.value }
          : { status: 'error' },
      )
    })
    return () => {
      current = false
    }
  }, [questId])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  const checkpoint = id
    ? state.status === 'ready'
      ? state.checkpoints.find((c) => c.id === id)
      : null
    : null
  if (state.status === 'error' || !state.quest || (id && !checkpoint)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.quests.missingCheckpoint')}
      </p>
    )
  }
  const next = Math.max(0, ...state.checkpoints.map((c) => c.position)) + 1
  return (
    <CheckpointForm
      questId={questId}
      fixed={state.quest.status !== 'draft'}
      position={next}
      checkpoint={checkpoint ?? null}
      onDone={() => void navigate(adminQuestPath(questId), { replace: true })}
    />
  )
}
