import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { usePositionWatch } from '../features/map/usePositionWatch'
import { rememberCamera } from '../features/quests/cameraChoice'
import { CheckinCamera } from '../features/quests/CheckinCamera'
import { placeAt } from '../features/quests/checkinPlace'
import { GpsLine } from '../features/quests/GpsLine'
import { inLanguage } from '../features/quests/questText'
import { setCheckedIn } from '../features/quests/stops'
import type { CameraErrorKey } from '../lib/camera/qrCamera'
import {
  finishCheckin,
  myQuestProgress,
  startCheckin,
  uploadCheckinPhoto,
} from '../lib/api/checkins'
import { questPoints } from '../lib/api/points'
import { questDetail, type Checkpoint, type QuestDetail } from '../lib/api/quests'
import type { BikeImage } from '../lib/image/bikeImage'
import { useOnline } from '../pwa/useOnline'
import '../features/quests/Quests.css'

/** Why a check-in didn't happen (keys under quests.checkin in the language files). */
type Problem =
  | 'tooFar'
  | 'poorAccuracy'
  | 'outOfOrder'
  | 'already'
  | 'tooManyTries'
  | 'closed'
  | 'expired'
  | 'photoMissing'
  | 'locationDenied'
  | 'locationFailed'
  | 'cameraDenied'
  | 'cameraMissing'
  | 'cameraFailed'
  | 'network'
  | 'failed'

type Shot = { image: BikeImage; url: string; takenAt: number }

/** How long the position is checked by itself after a photo. */
const LOOK_MS = 60_000
/** Between two questions to the server. */
const ASK_EVERY_MS = 3_000
/** A photo is used for as long as its slot on the server would be open, then taken again. */
const PHOTO_MS = 10 * 60_000

type Step =
  | { step: 'camera' }
  | { step: 'checking'; shot: Shot; until: number }
  | { step: 'sending'; shot: Shot }
  | {
      step: 'problem'
      shot: Shot | null
      problem: Problem
      distance?: number
      /** The check-in whose photo didn't get through: sending goes on with it. */
      checkin?: string
    }
  | { step: 'done'; shot: Shot; finished: 'complete' | 'review' | null; points: number | null }

const CAMERA_PROBLEMS: Record<CameraErrorKey, Problem> = {
  denied: 'cameraDenied',
  missing: 'cameraMissing',
  failed: 'cameraFailed',
}

/**
 * Checking in at a quest's checkpoint (M10 task 2, RK-176, RK-145; /quests/<id>/checkin/<id>):
 * the app's own camera with the checkpoint's photo rule, all on one screen without scrolling (the
 * tab bar is off and the picture takes what height is left). GPS runs from when the screen opens
 * until it closes, with how far the stop is above the camera (D92). After the shot the best recent
 * reading goes to the server, which checks it and forgets it but for the distance and accuracy; if
 * the rider isn't there by it yet, the photo is kept and the position is checked again for up to a
 * minute. Then the photo goes into its 10-minute slot. Then the quest's page comes back by itself at the next stop (D90); after the
 * last one this screen says what it earned. A quest can be carried on another day: what is done stays done.
 */
export function CheckinScreen() {
  const { t, i18n } = useTranslation()
  const { questId = '', checkpointId = '' } = useParams()
  const { user } = useAuth()
  const [quest, setQuest] = useState<QuestDetail | null | 'loading' | 'error'>('loading')

  useEffect(() => {
    let current = true
    void questDetail(questId).then((result) => {
      if (current) setQuest(result.ok ? result.value : 'error')
    })
    return () => {
      current = false
    }
  }, [questId])

  const loaded = typeof quest === 'object' ? quest : null
  const checkpoint = loaded?.checkpoints.find((c) => c.id === checkpointId)
  const name = checkpoint ? inLanguage(checkpoint.name, i18n.language) : ''

  let content
  if (quest === 'loading') {
    content = (
      <p className="screen-note" aria-busy="true">
        {t('quests.loading')}
      </p>
    )
  } else if (quest === 'error') {
    content = (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('quests.failed')}
      </p>
    )
  } else if (!loaded || !checkpoint) {
    content = <p className="screen-text">{t('quests.missing')}</p>
  } else if (!user) {
    content = <p className="screen-text">{t('quests.checkin.signIn')}</p>
  } else {
    content = (
      <CheckinFlow
        key={checkpoint.id}
        questId={loaded.id}
        checkpoint={checkpoint}
        riderId={user.id}
        name={name}
        rule={inLanguage(checkpoint.photoRule, i18n.language)}
        questPointsMax={loaded.points}
      />
    )
  }
  return (
    <SubScreen
      className="checkin"
      title={name || t('quests.checkin.title')}
      eyebrow={name ? t('quests.checkin.title') : t('screens.quest.title')}
      fallback={questId ? questPath(questId) : paths.quest}
    >
      {content}
    </SubScreen>
  )
}

function CheckinFlow({
  questId,
  checkpoint,
  riderId,
  name,
  rule,
  questPointsMax,
}: {
  questId: string
  checkpoint: Checkpoint
  riderId: string
  name: string
  rule: string
  /** The quest's points, to say when the day's 1 000 left fewer. */
  questPointsMax: number
}) {
  const { t, i18n } = useTranslation()
  const online = useOnline()
  const toast = useToast()
  const toQuest = useGoBack(questPath(questId))
  const [state, setState] = useState<Step>({ step: 'camera' })
  // A rider who leaves while the photo is sent isn't moved again when it has arrived.
  const here = useRef(false)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  // The shot's address goes with it.
  const shotUrl = state.step === 'camera' ? null : (state.shot?.url ?? null)
  useEffect(() => {
    if (!shotUrl) return
    return () => URL.revokeObjectURL(shotUrl)
  }, [shotUrl])

  const needsGps =
    state.step === 'camera' ||
    state.step === 'checking' ||
    (state.step === 'problem' && state.problem !== 'already' && state.problem !== 'closed')
  const gps = usePositionWatch(needsGps)
  const place = placeAt(gps.fix, checkpoint)

  function problem(
    shot: Shot | null,
    key: Problem,
    more: { distance?: number; checkin?: string } = {},
  ) {
    setState({ step: 'problem', shot, problem: key, ...more })
  }

  // The check below always works with the latest reading, without starting over.
  const latest = useRef({ gps, place, problem, send })
  useEffect(() => {
    latest.current = { gps, place, problem, send }
  })

  // After the shot: ask the server as soon as a reading says the rider is there, for a minute.
  useEffect(() => {
    if (state.step !== 'checking') return
    const { shot, until } = state
    let over = false
    let asking = false
    let askAt = 0
    /** How far the rider last was, by the phone or the server. */
    let away: number | null = null

    function end(key: Problem, distance?: number) {
      over = true
      latest.current.problem(shot, key, { distance })
    }

    async function look() {
      const { gps, place } = latest.current
      if (over) return
      if (gps.problem === 'denied') return end('locationDenied')
      if (place.at === 'away') away = place.distance
      if (Date.now() >= until) {
        if (asking) return end('network')
        if (away !== null) return end('tooFar', away)
        const nothing = place.at === 'settling' && place.accuracy === null
        return end(nothing ? 'locationFailed' : 'poorAccuracy')
      }
      if (asking || Date.now() < askAt || place.at !== 'here' || !gps.fix) return
      const { lat, lng, accuracy } = gps.fix
      asking = true
      const answer = await startCheckin(checkpoint.id, { lat, lng, accuracy })
      asking = false
      if (over) return
      askAt = Date.now() + ASK_EVERY_MS
      if (!answer.ok) return end(answer.error === 'network' ? 'network' : 'failed')
      const { value } = answer
      if (value.result === 'ok') {
        over = true
        return void latest.current.send(shot, value.checkin)
      }
      if (value.result === 'tooFar') away = value.distance
      else if (value.result !== 'poorAccuracy') end(value.result)
    }

    void look()
    const timer = window.setInterval(() => void look(), 500)
    return () => {
      over = true
      window.clearInterval(timer)
    }
  }, [state, checkpoint.id])

  function onShot(image: BikeImage) {
    check({ image, url: URL.createObjectURL(image.blob), takenAt: Date.now() })
  }

  function check(shot: Shot) {
    setState({ step: 'checking', shot, until: Date.now() + LOOK_MS })
  }

  /** Goes on with the photo already taken, while it is fresh; else the camera opens again. */
  function tryAgain(shot: Shot | null, checkin?: string) {
    if (gps.problem) gps.restart()
    if (!shot || Date.now() - shot.takenAt > PHOTO_MS) return setState({ step: 'camera' })
    if (checkin) return void send(shot, checkin)
    check(shot)
  }

  async function send(shot: Shot, checkin: string) {
    setState({ step: 'sending', shot })
    const uploaded = await uploadCheckinPhoto(riderId, checkin, shot.image)
    if (!uploaded.ok) {
      return problem(shot, uploaded.error === 'network' ? 'network' : 'failed', { checkin })
    }
    if (uploaded.value === 'late') return problem(shot, 'expired')
    const finished = await finishCheckin(checkin)
    if (!finished.ok) {
      return problem(shot, finished.error === 'network' ? 'network' : 'failed', { checkin })
    }
    if (finished.value === 'photoMissing') return problem(shot, 'photoMissing')
    if (finished.value === 'expired') return problem(shot, 'expired')
    if (finished.value === 'notFound') return problem(shot, 'failed')
    const progress = await myQuestProgress(questId)
    const run = progress.ok ? progress.value : null
    if (run?.status === 'completed') rememberCamera(questId, 'environment')
    if (!here.current) return
    if (run && run.status !== 'completed' && run.review !== 'pending') {
      setCheckedIn(questId)
      toast(t('quests.checkin.done', { name }))
      return toQuest()
    }
    const paid = run?.status === 'completed' ? await questPoints(run.runId) : null
    setState({
      step: 'done',
      shot,
      finished:
        run?.status === 'completed' ? 'complete' : run?.review === 'pending' ? 'review' : null,
      points: paid?.ok ? paid.value : null,
    })
  }

  const back = (
    <Link className="btn btn-ghost" to={questPath(questId)}>
      {t('quests.checkin.back')}
    </Link>
  )

  if (state.step === 'camera') {
    return (
      <>
        <GpsLine place={place} problem={gps.problem} />
        <CheckinCamera
          questId={questId}
          rule={rule}
          onShot={onShot}
          onProblem={(key) => problem(null, CAMERA_PROBLEMS[key])}
        />
        <details className="checkin-once">
          <summary>
            <Icon name="info" />
            {t('quests.checkin.once')}
          </summary>
          <p>{t('quests.checkin.onceMore')}</p>
        </details>
      </>
    )
  }

  const shot = state.shot ? (
    <div className="checkin-shot">
      <img src={state.shot.url} alt={t('quests.checkin.shotAlt')} />
    </div>
  ) : null

  if (state.step === 'checking' || state.step === 'sending') {
    return (
      <>
        {state.step === 'checking' ? <GpsLine place={place} problem={gps.problem} /> : null}
        {shot}
        <p className="screen-note" aria-busy="true">
          {t(state.step === 'checking' ? 'quests.checkin.checking' : 'quests.checkin.sending')}
        </p>
      </>
    )
  }

  if (state.step === 'done') {
    return (
      <>
        {shot}
        <p className="form-msg form-msg--ok" role="status">
          <Icon name="check" />
          {t('quests.checkin.done', { name })}
        </p>
        <p className="screen-text">
          {state.finished === 'complete'
            ? t('quests.checkin.complete')
            : state.finished === 'review'
              ? t('quests.checkin.review')
              : t('quests.checkin.next')}
        </p>
        {state.points !== null ? (
          <p className="points-earned num">{t('quests.checkin.points', { count: state.points })}</p>
        ) : null}
        {state.points !== null && state.points < questPointsMax ? (
          <p className="screen-note">{t('points.dailyLimit')}</p>
        ) : null}
        {back}
      </>
    )
  }

  const retries = state.problem !== 'already' && state.problem !== 'closed'
  const { shot: kept, checkin } = state
  return (
    <>
      {retries ? <GpsLine place={place} problem={gps.problem} /> : null}
      {shot}
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {state.problem === 'tooFar'
          ? (state.distance ?? 0) < 1000
            ? t('quests.checkin.tooFar', {
                count: state.distance ?? 0,
                radius: checkpoint.radiusM,
              })
            : t('quests.checkin.tooFarKm', {
                km: Math.round((state.distance ?? 0) / 1000).toLocaleString(i18n.language),
                radius: checkpoint.radiusM,
              })
          : t(`quests.checkin.${state.problem}`)}
      </p>
      {retries ? (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!online}
          onClick={() => tryAgain(kept, checkin)}
        >
          {t('quests.checkin.again')}
        </button>
      ) : null}
      {retries && kept ? (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setState({ step: 'camera' })}
        >
          <Icon name="camera" />
          {t('quests.checkin.newPhoto')}
        </button>
      ) : null}
      {back}
    </>
  )
}
