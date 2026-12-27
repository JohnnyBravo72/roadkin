import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questCardPath, questChallengePath, questCheckinPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { RouteMap } from '../features/map/RouteMap'
import { usePhonePosition } from '../features/map/usePhonePosition'
import { FromYou, FromYouControl } from '../features/quests/FromYou'
import { inLanguage, nextCheckpoint } from '../features/quests/questText'
import { directionsHere } from '../features/rideOut/directions'
import { myQuestProgress, type QuestProgress } from '../lib/api/checkins'
import { questCoverUrl, questDetail, type QuestDetail } from '../lib/api/quests'
import '../features/quests/Quests.css'

/**
 * A quest's page (M9 task 4; /quests/<id>): its cover and story, the facts, the route with its
 * checkpoints, and each checkpoint's photo rule and hint. An admin opens a draft here too, as its
 * preview (M9 task 3). From M10 task 2 the rider's progress: each checkpoint checked in or Check in,
 * and whether the quest is complete. The first check-in starts it; it can wait for another day.
 */
export function QuestDetailScreen() {
  const { t } = useTranslation()
  const { questId = '' } = useParams()
  return (
    <SubScreen title={t('quests.title')} eyebrow={t('screens.quest.title')} fallback={paths.quest}>
      <QuestPage key={questId} id={questId} />
    </SubScreen>
  )
}

function QuestPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; quest: QuestDetail | null }
  >({ status: 'loading' })
  const { phone, problem, locate } = usePhonePosition()
  const { user } = useAuth()
  const lang = i18n.language
  // The rider's own run, once the quest is known to be open for check-ins.
  const [progress, setProgress] = useState<QuestProgress | null | 'loading'>('loading')
  const open = state.status === 'ready' && state.quest?.status === 'published' && user !== null

  useEffect(() => {
    if (!open) return
    let current = true
    void myQuestProgress(id).then((result) => {
      if (current) setProgress(result.ok ? result.value : null)
    })
    return () => {
      current = false
    }
  }, [id, open])

  useEffect(() => {
    let current = true
    void questDetail(id).then((result) => {
      if (!current) return
      setState(result.ok ? { status: 'ready', quest: result.value } : { status: 'error' })
    })
    return () => {
      current = false
    }
  }, [id])

  if (state.status === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('quests.loading')}
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('quests.failed')}
      </p>
    )
  }
  const quest = state.quest
  if (!quest) return <p className="screen-text">{t('quests.missing')}</p>
  const checked = progress === 'loading' ? undefined : progress?.checkpoints
  const next = nextCheckpoint(quest.checkpoints, checked)
  return (
    <>
      {quest.status !== 'published' ? (
        <p className="form-msg" role="status">
          <Icon name="info" />
          {t('quests.previewNote')}
        </p>
      ) : null}
      {quest.coverPath ? (
        <img className="quest-cover" src={questCoverUrl(quest.coverPath)} alt="" />
      ) : null}
      <header>
        <span className="eyebrow">{quest.partnerName ?? inLanguage(quest.themeName, lang)}</span>
        <h2 className="h-l">{inLanguage(quest.title, lang)}</h2>
      </header>
      {inLanguage(quest.summary, lang) ? (
        <p className="screen-text">{inLanguage(quest.summary, lang)}</p>
      ) : null}
      <p className="quest-card__facts">
        {quest.routeKm !== null ? (
          <span className="num">{t('garage.km', { km: quest.routeKm.toLocaleString(lang) })}</span>
        ) : null}
        <span>{t('quests.checkpoints', { count: quest.checkpoints.length })}</span>
        <span>{t(`admin.quests.difficulties.${quest.difficulty}`)}</span>
        {quest.beginnerFriendly ? (
          <span className="status-pill">{t('quests.beginner')}</span>
        ) : null}
        <span className="quest-points num">{t('quests.points', { count: quest.points })}</span>
      </p>
      {quest.inOrder ? <p className="screen-note">{t('quests.inOrder')}</p> : null}
      {quest.routeLine || quest.checkpoints.length > 0 ? (
        <RouteMap
          line={quest.routeLine ?? []}
          pins={quest.checkpoints.map((c) => [c.lng, c.lat])}
          label={t(quest.routeLine ? 'quests.routeMap' : 'quests.marksMap')}
        />
      ) : null}
      {/* Without a route, the way is to the next numbered mark. */}
      {!quest.routeLine && next ? (
        <a
          className="btn btn-ghost"
          href={directionsHere([next.lng, next.lat], inLanguage(next.name, lang))}
        >
          <Icon name="route" />
          {t('quests.toNext', { number: quest.checkpoints.indexOf(next) + 1 })}
        </a>
      ) : null}
      <section aria-labelledby="quest-checkpoints">
        <h2 className="h-m" id="quest-checkpoints">
          {t('admin.quests.checkpoints')}
        </h2>
        {quest.status === 'published' ? (
          <QuestProgressLine
            questId={quest.id}
            signedIn={user !== null}
            progress={progress}
            total={quest.checkpoints.length}
          />
        ) : null}
        {user && quest.status === 'published' ? (
          <Link className="btn btn-ghost" to={questChallengePath(quest.id)}>
            <Icon name="users" />
            {t('challenges.create.open')}
          </Link>
        ) : null}
        <FromYouControl phone={phone} problem={problem} locate={() => void locate()} note="page" />
        <ol className="quest-checkpoints">
          {quest.checkpoints.map((checkpoint, index) => (
            <li key={checkpoint.id} className="card quest-checkpoint">
              <span className="quest-checkpoint__number num" aria-hidden="true">
                {index + 1}
              </span>
              <b>{inLanguage(checkpoint.name, lang)}</b>
              <span>
                <Icon name="camera" /> {inLanguage(checkpoint.photoRule, lang)}
              </span>
              {inLanguage(checkpoint.hint, lang) ? (
                <small className="profile-note">{inLanguage(checkpoint.hint, lang)}</small>
              ) : null}
              <FromYou phone={phone} place={[checkpoint.lng, checkpoint.lat]} />
              {open && progress !== 'loading' ? (
                <CheckpointAction
                  questId={quest.id}
                  checkpointId={checkpoint.id}
                  progress={progress}
                />
              ) : null}
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

/** Where the rider stands with this quest: not started, how far, complete, or being checked. */
function QuestProgressLine({
  questId,
  signedIn,
  progress,
  total,
}: {
  questId: string
  signedIn: boolean
  progress: QuestProgress | null | 'loading'
  total: number
}) {
  const { t } = useTranslation()
  if (!signedIn) return <p className="screen-note">{t('quests.progress.signIn')}</p>
  if (progress === 'loading') return null
  if (!progress) return <p className="screen-note">{t('quests.progress.start')}</p>
  if (progress.status === 'completed') {
    return (
      <>
        <p className="quest-progress is-done">
          <Icon name="check" />
          {t('quests.progress.complete')}
        </p>
        <Link className="btn btn-primary" to={questCardPath(questId)}>
          <Icon name="share" />
          {t('quests.card.open')}
        </Link>
      </>
    )
  }
  if (progress.review === 'pending') {
    return <p className="quest-progress is-checking">{t('quests.progress.review')}</p>
  }
  // A review didn't count the flagged check-ins: why, and they can be done again (M10 task 5).
  const rejected =
    progress.review === 'rejected' && progress.reviewNote ? (
      <p className="form-msg" role="status">
        <Icon name="info" />
        {t('quests.progress.rejected', { reason: progress.reviewNote })}
      </p>
    ) : null
  const count = Object.values(progress.checkpoints).filter((s) => s !== 'awaitingPhoto').length
  return (
    <>
      {rejected}
      <p className="quest-progress">
        {t('quests.progress.count', { count, total })} {t('quests.progress.later')}
      </p>
    </>
  )
}

/** A checkpoint checked in, being checked, or Check in. */
function CheckpointAction({
  questId,
  checkpointId,
  progress,
}: {
  questId: string
  checkpointId: string
  progress: QuestProgress | null
}) {
  const { t } = useTranslation()
  const state = progress?.checkpoints[checkpointId]
  if (state === 'done' || state === 'checking') {
    return (
      <span className={state === 'done' ? 'quest-state is-done' : 'quest-state is-checking'}>
        <Icon name="check" />
        {t(state === 'done' ? 'quests.progress.done' : 'quests.progress.checking')}
      </span>
    )
  }
  if (progress && (progress.status === 'completed' || progress.review === 'pending')) return null
  return (
    <Link
      className="btn btn-primary btn-sm quest-checkin"
      to={questCheckinPath(questId, checkpointId)}
    >
      <Icon name="camera" />
      {t('quests.progress.checkIn')}
    </Link>
  )
}
