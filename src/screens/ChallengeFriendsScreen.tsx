import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { kinTabPath, paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useToast } from '../components/toast/toastContext'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import {
  CHALLENGE_DAYS,
  CHALLENGE_MAX_FRIENDS,
  createChallenge,
  type ChallengeError,
} from '../lib/api/challenges'
import { listMyKin, type Kin } from '../lib/api/kin'
import { useOnline } from '../pwa/useOnline'
import '../features/challenges/Challenges.css'

/**
 * Challenge friends to a quest (M11 task 2, RK-151): up to 10 friends and a deadline. The database
 * checks again who may be challenged (friends, never across a block) and the day's limit.
 */
export function ChallengeFriendsScreen() {
  const { t } = useTranslation()
  const { questId = '' } = useParams()
  const { status } = useAuth()
  return (
    <SubScreen
      title={t('challenges.create.title')}
      eyebrow={t('challenges.title')}
      intro={t('challenges.create.intro')}
      fallback={questPath(questId)}
    >
      {status === 'signedIn' ? (
        <PickFriends questId={questId} />
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('challenges.signIn')} />
      ) : null}
    </SubScreen>
  )
}

function PickFriends({ questId }: { questId: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const online = useOnline()
  const navigate = useNavigate()
  const ids = useId()
  const [friends, setFriends] = useState<Kin[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [days, setDays] = useState<number>(7)
  const [error, setError] = useState<ChallengeError | 'none' | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    void listMyKin().then((result) => {
      if (!current) return
      if (result.ok) setFriends(result.value)
      else setFailed(true)
    })
    return () => {
      current = false
    }
  }, [])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('challenges.failed')}
      </p>
    )
  }
  if (!friends) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('challenges.loading')}
      </p>
    )
  }
  if (friends.length === 0) {
    return (
      <>
        <p className="screen-note">{t('challenges.create.noFriends')}</p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void navigate(kinTabPath('find'))}
        >
          {t('challenges.create.findFriends')}
        </button>
      </>
    )
  }

  const full = picked.length >= CHALLENGE_MAX_FRIENDS
  function toggle(id: string) {
    setError(null)
    setPicked((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    )
  }

  async function send() {
    if (picked.length === 0) return setError('none')
    setBusy(true)
    setError(null)
    const result = await createChallenge(questId, picked, days)
    setBusy(false)
    if (!result.ok) return setError(result.error)
    toast(t('challenges.create.sent'))
    void navigate(paths.questChallenges, { replace: true })
  }

  return (
    <div className="profile-form">
      <fieldset className="profile-field">
        <legend className="profile-label">
          {t('challenges.create.friends', { count: CHALLENGE_MAX_FRIENDS })}
        </legend>
        <ul className="card card--flush row-list challenge-friends">
          {friends.map((friend) => {
            const on = picked.includes(friend.id)
            return (
              <li key={friend.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && full}
                    onChange={() => toggle(friend.id)}
                  />
                  <span>{friend.displayName ?? t('kin.aRider')}</span>
                </label>
              </li>
            )
          })}
        </ul>
        {full ? <p className="profile-note">{t('challenges.create.full')}</p> : null}
      </fieldset>
      <div className="profile-field">
        <span className="profile-label" id={`${ids}-days`}>
          {t('challenges.create.deadline')}
        </span>
        <div className="chips" role="group" aria-labelledby={`${ids}-days`}>
          {CHALLENGE_DAYS.map((option) => (
            <button
              key={option}
              type="button"
              className="chip hit"
              aria-pressed={days === option}
              onClick={() => setDays(option)}
            >
              {t('challenges.create.days', { count: option })}
            </button>
          ))}
        </div>
      </div>
      <p className="profile-note">{t('challenges.create.bonusNote')}</p>
      {error ? (
        <p className="form-msg" role="alert">
          <Icon name="alert" />
          {t(`challenges.create.errors.${error}`)}
        </p>
      ) : null}
      <button
        type="button"
        className="btn btn-primary"
        disabled={busy || !online}
        onClick={() => void send()}
      >
        {t('challenges.create.send', { count: picked.length })}
      </button>
    </div>
  )
}
