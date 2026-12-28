import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { useGoBack } from '../app/useGoBack'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { rememberCamera } from '../features/quests/cameraChoice'
import { CheckinCamera } from '../features/quests/CheckinCamera'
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

type Shot = { image: BikeImage; url: string }

type Step =
  | { step: 'camera' }
  | { step: 'checking'; shot: Shot }
  | { step: 'sending'; shot: Shot }
  | { step: 'problem'; shot: Shot | null; problem: Problem; distance?: number }
  | { step: 'done'; shot: Shot; finished: 'complete' | 'review' | null; points: number | null }

const CAMERA_PROBLEMS: Record<CameraErrorKey, Problem> = {
  denied: 'cameraDenied',
  missing: 'cameraMissing',
  failed: 'cameraFailed',
}

/**
 * Checking in at a quest's checkpoint (M10 task 2, RK-176, RK-145; /quests/<id>/checkin/<id>):
 * the app's own camera with the checkpoint's photo rule, all on one screen without scrolling (the
 * tab bar is off and the picture takes what height is left); on the shot one reading of the phone's
 * position, which the server checks and forgets but for the distance; then the photo goes into
 * its 10-minute slot. Then the quest's page comes back by itself at the next stop (D90); after the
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
  const { t } = useTranslation()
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

  function problem(shot: Shot | null, key: Problem, distance?: number) {
    setState({ step: 'problem', shot, problem: key, distance })
  }

  function onShot(image: BikeImage) {
    const shot = { image, url: URL.createObjectURL(image.blob) }
    setState({ step: 'checking', shot })
    if (!('geolocation' in navigator)) return problem(shot, 'locationFailed')
    // One reading, taken now and only now: nothing older, nothing kept on the phone.
    navigator.geolocation.getCurrentPosition(
      (position) =>
        void check(shot, {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Math.max(1, position.coords.accuracy),
        }),
      (error) =>
        problem(shot, error.code === error.PERMISSION_DENIED ? 'locationDenied' : 'locationFailed'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
  }

  async function check(shot: Shot, at: { lat: number; lng: number; accuracy: number }) {
    const answer = await startCheckin(checkpoint.id, at)
    if (!answer.ok) return problem(shot, answer.error === 'network' ? 'network' : 'failed')
    const value = answer.value
    if (value.result === 'tooFar') return problem(shot, 'tooFar', value.distance)
    if (value.result !== 'ok') return problem(shot, value.result)
    await send(shot, value.checkin)
  }

  async function send(shot: Shot, checkin: string) {
    setState({ step: 'sending', shot })
    const uploaded = await uploadCheckinPhoto(riderId, checkin, shot.image)
    if (!uploaded.ok) return problem(shot, uploaded.error === 'network' ? 'network' : 'failed')
    if (uploaded.value === 'late') return problem(shot, 'expired')
    const finished = await finishCheckin(checkin)
    if (!finished.ok) return problem(shot, finished.error === 'network' ? 'network' : 'failed')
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
    <img className="checkin-shot" src={state.shot.url} alt={t('quests.checkin.shotAlt')} />
  ) : null

  if (state.step === 'checking' || state.step === 'sending') {
    return (
      <>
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

  return (
    <>
      {shot}
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {state.problem === 'tooFar'
          ? t('quests.checkin.tooFar', { count: state.distance ?? 0, radius: checkpoint.radiusM })
          : t(`quests.checkin.${state.problem}`)}
      </p>
      {state.problem === 'already' || state.problem === 'closed' ? null : (
        <button
          type="button"
          className="btn btn-primary"
          disabled={!online}
          onClick={() => setState({ step: 'camera' })}
        >
          {t('quests.checkin.again')}
        </button>
      )}
      {back}
    </>
  )
}
