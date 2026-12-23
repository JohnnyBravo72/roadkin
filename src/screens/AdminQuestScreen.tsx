import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminQuestPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { QuestForm } from '../features/admin/quests/QuestForm'
import { QuestCheckpoints, QuestPublish } from '../features/admin/quests/QuestCheckpoints'
import { QuestCover } from '../features/admin/quests/QuestCover'
import { QuestHistory } from '../features/admin/quests/QuestHistory'
import { QuestRoute } from '../features/admin/quests/QuestRoute'
import { StaffOnly } from '../features/admin/StaffOnly'
import { useAuth } from '../features/auth/authContext'
import { adminCheckpoints, adminQuest, type Checkpoint, type Quest } from '../lib/api/quests'
import '../features/admin/Admin.css'

/** Admin › Quests › one quest, or a new draft (M9 task 3). Admins only. */
export default function AdminQuestScreen() {
  const { t } = useTranslation()
  const { questId = 'new' } = useParams()
  const isNew = questId === 'new'
  return (
    <SubScreen
      title={t(isNew ? 'admin.quests.new' : 'admin.quests.edit')}
      eyebrow={t('admin.quests.title')}
      fallback={paths.adminQuests}
    >
      <StaffOnly adminOnly>
        <QuestEditor key={questId} id={isNew ? null : questId} />
      </StaffOnly>
    </SubScreen>
  )
}

function QuestEditor({ id }: { id: string | null }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ready'; quest: Quest | null; checkpoints: Checkpoint[] }
  >(id ? { status: 'loading' } : { status: 'ready', quest: null, checkpoints: [] })
  // A new route (or later, checkpoints) loads the quest again.
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id) return
    let current = true
    void Promise.all([adminQuest(id), adminCheckpoints(id)]).then(([quest, list]) => {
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
  }, [id, attempt])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('admin.loading')}
      </p>
    )
  }
  if (state.status === 'error' || (id && !state.quest)) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t(state.status === 'error' ? 'admin.failed' : 'admin.quests.missing')}
      </p>
    )
  }
  return (
    <>
      <QuestForm
        quest={state.quest}
        // A new draft opens as itself, ready for its route and checkpoints.
        onSaved={(savedId) =>
          void navigate(id ? paths.adminQuests : adminQuestPath(savedId), { replace: true })
        }
        onDeleted={() => void navigate(paths.adminQuests, { replace: true })}
      />
      {state.quest ? (
        <>
          <QuestRoute
            quest={state.quest}
            pins={state.checkpoints.map((c) => [c.lng, c.lat])}
            onChanged={() => setAttempt((n) => n + 1)}
          />
          <QuestCheckpoints
            quest={state.quest}
            checkpoints={state.checkpoints}
            onChanged={() => setAttempt((n) => n + 1)}
          />
          <QuestCover quest={state.quest} onChanged={() => setAttempt((n) => n + 1)} />
          {user ? (
            <QuestHistory
              ownId={user.id}
              rowIds={[state.quest.id, ...state.checkpoints.map((c) => c.id)]}
            />
          ) : null}
          <QuestPublish quest={state.quest} onChanged={() => setAttempt((n) => n + 1)} />
        </>
      ) : null}
    </>
  )
}
