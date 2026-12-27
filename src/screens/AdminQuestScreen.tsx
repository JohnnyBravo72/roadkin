import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { adminQuestPath, adminQuestSpotsPath, paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { CoverSection } from '../features/admin/CoverSection'
import { GpxLine } from '../features/admin/GpxLine'
import { QuestForm } from '../features/admin/quests/QuestForm'
import { QuestCheckpoints, QuestPublish } from '../features/admin/quests/QuestCheckpoints'
import { QuestHistory } from '../features/admin/quests/QuestHistory'
import { QuestLibraryRoute } from '../features/admin/quests/QuestLibraryRoute'
import { StaffOnly } from '../features/admin/StaffOnly'
import { useAuth } from '../features/auth/authContext'
import {
  adminCheckpoints,
  adminQuest,
  saveQuestRoute,
  setQuestCover,
  type Checkpoint,
  type Quest,
} from '../lib/api/quests'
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
  const quest = state.quest
  const reload = () => setAttempt((n) => n + 1)
  // A new draft goes on to its map, to mark its spots; Back from there is the draft itself.
  async function saved(savedId: string) {
    if (id) return navigate(paths.adminQuests, { replace: true })
    await navigate(adminQuestPath(savedId), { replace: true })
    await navigate(adminQuestSpotsPath(savedId))
  }
  return (
    <>
      <QuestForm
        quest={quest}
        onSaved={(savedId) => void saved(savedId)}
        onDeleted={() => void navigate(paths.adminQuests, { replace: true })}
      />
      {quest ? (
        <>
          <QuestCheckpoints quest={quest} checkpoints={state.checkpoints} onChanged={reload} />
          {/* Optional. A draft's route may be replaced; a published quest keeps its own. */}
          <GpxLine
            id={quest.id}
            title={t('admin.quests.route')}
            line={quest.routeLine}
            km={quest.routeKm}
            pins={state.checkpoints.map((c) => [c.lng, c.lat])}
            editable={quest.status === 'draft'}
            texts={{
              empty: t('admin.quests.noRoute'),
              saved: t('admin.quests.routeSaved'),
              note: t(quest.status === 'draft' ? 'admin.quests.gpxNote' : 'admin.quests.routeKept'),
            }}
            save={(points) => saveQuestRoute(quest.id, points)}
            onChanged={reload}
          />
          <CoverSection
            id={quest.id}
            coverPath={quest.coverPath}
            save={(image) => setQuestCover(quest.id, image, quest.coverPath)}
            onChanged={reload}
          />
          <QuestLibraryRoute quest={quest} />
          {user ? (
            <QuestHistory
              ownId={user.id}
              rowIds={[quest.id, ...state.checkpoints.map((c) => c.id)]}
            />
          ) : null}
          <QuestPublish quest={quest} onChanged={reload} />
        </>
      ) : null}
    </>
  )
}
