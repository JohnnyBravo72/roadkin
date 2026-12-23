import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminQuestCheckpointPath } from '../../../app/paths'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import {
  archiveQuest,
  publishQuest,
  type Checkpoint,
  type PublishAnswer,
  type Quest,
} from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'

/** A quest's checkpoints in order, each opening its page; Add checkpoint while it is a draft. */
export function QuestCheckpoints({
  quest,
  checkpoints,
}: {
  quest: Quest
  checkpoints: Checkpoint[]
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language as 'en' | 'lv' | 'ru'
  return (
    <section className="admin-section" aria-labelledby={`checkpoints-${quest.id}`}>
      <h2 className="h-m" id={`checkpoints-${quest.id}`}>
        {t('admin.quests.checkpoints')}
      </h2>
      {checkpoints.length === 0 ? (
        <p className="screen-note">{t('admin.quests.noCheckpoints')}</p>
      ) : (
        <ol className="card row-list">
          {checkpoints.map((checkpoint, index) => (
            <li key={checkpoint.id}>
              <Link
                to={adminQuestCheckpointPath(quest.id, checkpoint.id)}
                className="admin-partner"
              >
                <b>
                  {index + 1}. {checkpoint.name[lang] ?? checkpoint.name.en}
                </b>
                <small>
                  {checkpoint.photoRule[lang] ?? checkpoint.photoRule.en} ·{' '}
                  {t('admin.quests.metres', { m: checkpoint.radiusM })}
                </small>
              </Link>
            </li>
          ))}
        </ol>
      )}
      {quest.status === 'draft' ? (
        <Link to={adminQuestCheckpointPath(quest.id, 'new')} className="btn btn-ghost">
          {t('admin.quests.addCheckpoint')}
        </Link>
      ) : null}
    </section>
  )
}

/** Publish a draft, or archive a published quest; each with a second tap. */
export function QuestPublish({ quest, onChanged }: { quest: Quest; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<Exclude<PublishAnswer, 'published'> | 'failed' | null>(null)

  if (quest.status === 'archived') {
    return <p className="screen-note">{t('admin.quests.archivedNote')}</p>
  }
  const publishing = quest.status === 'draft'

  async function run() {
    if (!armed) return setArmed(true)
    setBusy(true)
    setArmed(false)
    setAnswer(null)
    if (publishing) {
      const result = await publishQuest(quest.id)
      setBusy(false)
      if (!result.ok) return setAnswer('failed')
      if (result.value !== 'published') return setAnswer(result.value)
      toast(t('admin.quests.published'))
    } else {
      const result = await archiveQuest(quest.id)
      setBusy(false)
      if (!result.ok) return setAnswer('failed')
      toast(t('admin.quests.archived'))
    }
    onChanged()
  }

  return (
    <section className="admin-section" aria-labelledby={`publish-${quest.id}`}>
      <h2 className="h-m" id={`publish-${quest.id}`}>
        {t(publishing ? 'admin.quests.publishTitle' : 'admin.quests.archiveTitle')}
      </h2>
      <p className="screen-note">
        {t(publishing ? 'admin.quests.publishNote' : 'admin.quests.archiveNote')}
      </p>
      {answer ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`admin.quests.publishErrors.${answer}`)}
        </p>
      ) : null}
      <button
        type="button"
        className={armed ? 'btn btn-primary is-armed' : 'btn btn-primary'}
        disabled={busy || !online}
        onBlur={() => setArmed(false)}
        onClick={() => void run()}
      >
        {armed
          ? t('admin.quests.tapAgain')
          : t(publishing ? 'admin.quests.publish' : 'admin.quests.archive')}
      </button>
    </section>
  )
}
