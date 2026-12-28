import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import {
  adminQuestCheckpointPath,
  adminQuestPath,
  adminQuestSpotsPath,
  questPath,
} from '../../../app/paths'
import { Icon } from '../../../components/icons/Icon'
import { useToast } from '../../../components/toast/toastContext'
import {
  archiveQuest,
  copyQuest,
  moveCheckpoint,
  publishQuest,
  type Checkpoint,
  type PublishAnswer,
  type Quest,
} from '../../../lib/api/quests'
import { useOnline } from '../../../pwa/useOnline'

/**
 * A quest's checkpoints in order, each opening its page; while it is a draft, Mark spots on the map
 * puts several down in one go, and Add checkpoint adds one with its texts.
 */
export function QuestCheckpoints({
  quest,
  checkpoints,
  onChanged,
}: {
  quest: Quest
  checkpoints: Checkpoint[]
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const draft = quest.status === 'draft'

  async function move(id: string, up: boolean) {
    setBusy(true)
    await moveCheckpoint(id, up)
    setBusy(false)
    onChanged()
  }
  const lang = i18n.language as 'en' | 'lv' | 'ru'
  return (
    <section className="admin-section" aria-labelledby={`checkpoints-${quest.id}`}>
      <h2 className="h-m" id={`checkpoints-${quest.id}`}>
        {t('admin.quests.checkpoints')}
      </h2>
      {checkpoints.length === 0 ? (
        <p className="screen-note">{t('admin.quests.noCheckpoints')}</p>
      ) : (
        <ol className="card card--flush row-list">
          {checkpoints.map((checkpoint, index) => {
            const name =
              checkpoint.name[lang] ??
              checkpoint.name.en ??
              t('map.points.mark', { number: index + 1 })
            return (
              <li key={checkpoint.id} className="admin-cp">
                <Link
                  to={adminQuestCheckpointPath(quest.id, checkpoint.id)}
                  className="admin-partner"
                >
                  <b>
                    {index + 1}. {name}
                  </b>
                  <small>
                    {checkpoint.photoRule[lang] ??
                      checkpoint.photoRule.en ??
                      t('admin.quests.spots.needsTexts')}{' '}
                    · {t('admin.quests.metres', { m: checkpoint.radiusM })}
                  </small>
                </Link>
                {draft ? (
                  <span className="admin-cp__move">
                    <button
                      type="button"
                      className="iconbtn"
                      disabled={busy || !online || index === 0}
                      aria-label={t('admin.quests.moveUp', { name })}
                      onClick={() => void move(checkpoint.id, true)}
                    >
                      <Icon name="back" />
                    </button>
                    <button
                      type="button"
                      className="iconbtn"
                      disabled={busy || !online || index === checkpoints.length - 1}
                      aria-label={t('admin.quests.moveDown', { name })}
                      onClick={() => void move(checkpoint.id, false)}
                    >
                      <Icon name="next" />
                    </button>
                  </span>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
      {draft ? (
        <>
          <Link to={adminQuestSpotsPath(quest.id)} className="btn btn-primary">
            <Icon name="pin" />
            {t('admin.quests.spots.open')}
          </Link>
          <Link to={adminQuestCheckpointPath(quest.id, 'new')} className="btn btn-ghost">
            {t('admin.quests.addCheckpoint')}
          </Link>
        </>
      ) : null}
    </section>
  )
}

/** Publish a draft, or archive a published quest; each with a second tap. */
export function QuestPublish({ quest, onChanged }: { quest: Quest; onChanged: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<Exclude<PublishAnswer, 'published'> | 'failed' | null>(null)

  if (quest.status === 'archived') {
    return <p className="screen-note">{t('admin.quests.archivedNote')}</p>
  }
  const publishing = quest.status === 'draft'

  async function copy() {
    setBusy(true)
    const result = await copyQuest(quest.id)
    setBusy(false)
    if (!result.ok) return setAnswer('failed')
    toast(t('admin.quests.copied'))
    void navigate(adminQuestPath(result.value))
  }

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
      <Link to={questPath(quest.id)} className="btn btn-ghost">
        {t('admin.quests.preview')}
      </Link>
      {publishing && quest.replaces ? (
        <p className="screen-note">{t('admin.quests.replacesNote')}</p>
      ) : null}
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
      {publishing ? null : (
        <>
          <p className="screen-note">{t('admin.quests.copyNote')}</p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || !online}
            onClick={() => void copy()}
          >
            {t('admin.quests.copy')}
          </button>
        </>
      )}
    </section>
  )
}
