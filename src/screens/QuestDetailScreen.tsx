import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questCardPath, questChallengePath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { PagePlaceholder } from '../components/cover/PagePlaceholder'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { RouteMap } from '../features/map/RouteMap'
import type { LngLat } from '../features/map/mapStyle'
import { usePhonePosition, type PositionProblem } from '../features/map/usePhonePosition'
import { usePositionWatch } from '../features/map/usePositionWatch'
import { BeginQuest } from '../features/quests/BeginQuest'
import { DoneStops } from '../features/quests/DoneStops'
import { FromYou, FromYouControl } from '../features/quests/FromYou'
import { NextStop } from '../features/quests/NextStop'
import { inLanguage } from '../features/quests/questText'
import { keptQuestCard } from '../features/quests/usePublishedQuests'
import { isDone, nextStop, takeCheckedIn } from '../features/quests/stops'
import { peekKept } from '../lib/kept/kept'
import { myQuestProgress, type QuestProgress } from '../lib/api/checkins'
import { questDetail, type QuestCard, type QuestDetail } from '../lib/api/quests'
import { useKept } from '../lib/kept/useKept'
import '../features/quests/Quests.css'

/**
 * A quest's page (M9 task 4; /quests/<id>): its cover and story, the facts, and the map with every
 * numbered stop. Under it only the next stop (D90), with Take photo; the stops checked in fold into
 * Done, and later ones aren't listed. The first check-in starts the quest; it can wait for another
 * day. An admin opens a draft here too, as its preview (M9 task 3), with every stop listed.
 */
export function QuestDetailScreen() {
  const { questId = '' } = useParams()
  return <QuestPage key={questId} id={questId} />
}

/** Before the quest is read, or without one: the tab's own words. */
function QuestFrame({
  loading = false,
  card,
  children,
}: {
  loading?: boolean
  /** From the list it was opened from: its name and cover are there at once. */
  card?: QuestCard
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return (
    <SubScreen
      title={card ? inLanguage(card.title, lang) : t('quests.title')}
      eyebrow={
        card ? (card.partnerName ?? inLanguage(card.themeName, lang)) : t('screens.quest.title')
      }
      fallback={paths.quest}
      hero={card ? questHero(card) : loading ? { photo: null, art: null } : undefined}
    >
      {children}
    </SubScreen>
  )
}

const questHero = (quest: QuestCard) => ({
  photo: quest.coverPath,
  art: quest.kind === 'partner' ? ('trophy' as const) : ('flag' as const),
})

/** Null before the rider starts. */
type Progress = QuestProgress | null | 'loading' | 'failed'

function QuestPage({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  // A draft (an admin's preview) is never kept on the phone.
  const loaded = useKept(
    `quest:${id}`,
    (quest: QuestDetail | null) => (quest?.status === 'published' ? 'public' : 'visit'),
    () => questDetail(id),
  )
  const { phone, problem, locate } = usePhonePosition()
  // Once the phone's position is known, how far the next stop is follows the rider (D92). Which
  // stop is the nearest stays as it was when the page opened, so the card doesn't change on its own.
  const { fix } = usePositionWatch(phone !== null)
  const { user } = useAuth()
  const lang = i18n.language
  // The rider's own run, once the quest is known to be open for check-ins.
  const [progress, setProgress] = useState<Progress>('loading')
  const [attempt, setAttempt] = useState(0)
  // In a quest in any order: the stop picked on the map.
  const [picked, setPicked] = useState<string | null>(null)
  const [arrive, setArrive] = useState(false)
  const quest = loaded.value
  const open = quest?.status === 'published' && user !== null

  useEffect(() => {
    if (!open) return
    let current = true
    void myQuestProgress(id).then((result) => {
      if (!current) return
      setProgress(result.ok ? result.value : 'failed')
      setArrive(takeCheckedIn(id))
    })
    return () => {
      current = false
    }
  }, [id, open, attempt])

  if (quest === undefined && !loaded.error) {
    return (
      <QuestFrame loading card={keptQuestCard(id)}>
        <PagePlaceholder text={t('quests.loading')} />
      </QuestFrame>
    )
  }
  if (quest === undefined) {
    return (
      <QuestFrame>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('quests.failed')}
        </p>
      </QuestFrame>
    )
  }
  if (!quest) {
    return (
      <QuestFrame>
        <p className="screen-text">{t('quests.missing')}</p>
      </QuestFrame>
    )
  }
  const stops = quest.checkpoints
  const preview = quest.status !== 'published'
  const run = typeof progress === 'object' ? progress : null
  const states = run?.checkpoints
  const done = stops.flatMap((stop, index) => {
    const state = states?.[stop.id]
    return state && isDone(states, stop.id) ? [{ stop, number: index + 1, state }] : []
  })
  const started = done.length > 0 || run?.review === 'rejected'
  // Known once the rider's progress is; a visitor sees the first stop.
  const known = user === null || typeof progress === 'object'
  const over = run?.status === 'completed' || run?.review === 'pending'
  const next =
    preview || !known || over
      ? null
      : nextStop(stops, { states, inOrder: quest.inOrder, started, picked, phone })
  // Before the first check-in. While that is being read: unless this phone knows it is under way.
  const beginning = known
    ? next !== null && !started
    : !preview &&
      progress === 'loading' &&
      !peekKept<{ questId: string }[]>('quests:under-way')?.some(({ questId }) => questId === id)
  const mayPick = next !== null && !quest.inOrder && stops.length - done.length > 1
  return (
    <SubScreen
      title={inLanguage(quest.title, lang)}
      eyebrow={quest.partnerName ?? inLanguage(quest.themeName, lang)}
      fallback={paths.quest}
      hero={questHero(quest)}
    >
      {quest.status !== 'published' ? (
        <p className="form-msg" role="status">
          <Icon name="info" />
          {t('quests.previewNote')}
        </p>
      ) : null}
      <div className="fact-chips">
        {quest.routeKm !== null ? (
          <span className="fact-chip num">
            {t('garage.km', { km: quest.routeKm.toLocaleString(lang) })}
          </span>
        ) : null}
        <span className="fact-chip">{t('quests.stop.total', { count: stops.length })}</span>
        <span className="fact-chip">{t(`admin.quests.difficulties.${quest.difficulty}`)}</span>
        {quest.beginnerFriendly ? <span className="fact-chip">{t('quests.beginner')}</span> : null}
        <span className="fact-chip is-points num">
          {t('quests.points', { count: quest.points })}
        </span>
      </div>
      {inLanguage(quest.summary, lang) ? (
        <p className="screen-text">{inLanguage(quest.summary, lang)}</p>
      ) : null}
      {beginning ? <BeginQuest stop={next} phone={phone} mayCheckIn={open} /> : null}
      {quest.inOrder ? <p className="screen-note">{t('quests.inOrder')}</p> : null}
      {quest.routeLine || stops.length > 0 ? (
        <RouteMap
          line={quest.routeLine ?? []}
          pins={stops.map((stop) => [stop.lng, stop.lat])}
          states={
            preview
              ? undefined
              : stops.map((stop) =>
                  isDone(states, stop.id) ? 'done' : stop.id === next?.id ? 'next' : 'left',
                )
          }
          onPick={mayPick ? (index) => setPicked(stops[index].id) : undefined}
          label={t(quest.routeLine ? 'quests.routeMap' : 'quests.marksMap')}
        />
      ) : null}
      {preview ? (
        <AllStops quest={quest} phone={phone} problem={problem} locate={() => void locate()} />
      ) : (
        <>
          <QuestProgressLine
            questId={quest.id}
            signedIn={user !== null}
            progress={progress}
            done={done.length}
            total={stops.length}
            retry={() => {
              setProgress('loading')
              setAttempt((n) => n + 1)
            }}
          />
          {next ? (
            <>
              <NextStop
                stop={next}
                number={stops.indexOf(next) + 1}
                total={stops.length}
                phone={fix ? [fix.lng, fix.lat] : phone}
                mayCheckIn={open}
                arrive={arrive}
              />
              {mayPick ? <p className="screen-note">{t('quests.stop.pickAnother')}</p> : null}
              <FromYouControl
                phone={phone}
                problem={problem}
                locate={() => void locate()}
                note="stop"
              />
            </>
          ) : null}
          {run && done.length > 0 ? <DoneStops stops={done} runId={run.runId} /> : null}
          {user ? (
            <Link className="btn btn-ghost" to={questChallengePath(quest.id)}>
              <Icon name="users" />
              {t('challenges.create.open')}
            </Link>
          ) : null}
        </>
      )}
    </SubScreen>
  )
}

/** Every stop with its photo rule and hint: an admin's preview only. */
function AllStops({
  quest,
  phone,
  problem,
  locate,
}: {
  quest: QuestDetail
  phone: LngLat | null
  problem: PositionProblem | null
  locate: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return (
    <section aria-labelledby="quest-checkpoints">
      <h2 className="h-m" id="quest-checkpoints">
        {t('admin.quests.checkpoints')}
      </h2>
      <FromYouControl phone={phone} problem={problem} locate={locate} note="page" />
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
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Where the rider stands with this quest: not started, how far, complete, or being checked. */
function QuestProgressLine({
  questId,
  signedIn,
  progress,
  done,
  total,
  retry,
}: {
  questId: string
  signedIn: boolean
  progress: Progress
  done: number
  total: number
  retry: () => void
}) {
  const { t } = useTranslation()
  if (!signedIn) return <p className="screen-note">{t('quests.progress.signIn')}</p>
  if (progress === 'loading') {
    return (
      <p className="screen-note" aria-busy="true">
        {t('quests.stop.loading')}
      </p>
    )
  }
  if (progress === 'failed') {
    return (
      <>
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t('quests.stop.failed')}
        </p>
        <button type="button" className="btn btn-ghost" onClick={retry}>
          {t('quests.checkin.again')}
        </button>
      </>
    )
  }
  if (progress?.status === 'completed') {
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
  if (progress?.review === 'pending') {
    return (
      <>
        <p className="quest-progress is-checking">{t('quests.progress.review')}</p>
        <p className="screen-note">{t('quests.progress.reviewPhotos')}</p>
      </>
    )
  }
  // A review didn't count the flagged check-ins: why; those stops are next again (M10 task 5).
  const rejected =
    progress?.review === 'rejected' && progress.reviewNote ? (
      <p className="form-msg" role="status">
        <Icon name="info" />
        {t('quests.progress.rejected', { reason: progress.reviewNote })}
      </p>
    ) : null
  if (done === 0 && !rejected) return <p className="screen-note">{t('quests.stop.start')}</p>
  return (
    <>
      {rejected}
      <div className="quest-line">
        <p className="quest-progress">{t('quests.stop.doneOf', { count: done, total })}</p>
        <div className="quest-line__bar" aria-hidden="true">
          <span style={{ width: `${(done / total) * 100}%` }} />
        </div>
        <p className="screen-note">{t('quests.progress.later')}</p>
      </div>
    </>
  )
}
