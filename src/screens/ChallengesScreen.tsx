import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { EmptyState } from '../components/art/EmptyState'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { useAuth } from '../features/auth/authContext'
import { SignInFirst } from '../features/auth/SignInFirst'
import { ChallengeCard } from '../features/challenges/ChallengeCard'
import { OfficialChallenges } from '../features/challenges/OfficialChallenges'
import { useLiveNow } from '../features/live/liveContext'
import { myChallenges, type Challenge } from '../lib/api/challenges'
import '../features/challenges/Challenges.css'

/**
 * Quest › Challenges: official ones first (M11 task 3, RK-186), then friend challenges (task 2,
 * RK-151–153): invitations, those going on, then ended ones.
 */
export function ChallengesScreen() {
  const { t } = useTranslation()
  const { status } = useAuth()
  return (
    <SubScreen
      title={t('challenges.title')}
      eyebrow={t('screens.quest.title')}
      intro={t('challenges.intro')}
      fallback={paths.quest}
      hero={{ photo: null, art: 'duel' }}
    >
      {status === 'signedIn' ? (
        <>
          <OfficialChallenges />
          <ChallengeLists />
        </>
      ) : status === 'signedOut' ? (
        <SignInFirst text={t('challenges.signIn')} />
      ) : null}
    </SubScreen>
  )
}

function ChallengeLists() {
  const { t } = useTranslation()
  const [list, setList] = useState<Challenge[] | null>(null)
  const [failed, setFailed] = useState(false)
  const now = useLiveNow()

  const load = useCallback(async () => {
    const result = await myChallenges()
    if (result.ok) setList(result.value)
    else setFailed(true)
  }, [])

  useEffect(() => {
    let current = true
    void myChallenges().then((result) => {
      if (!current) return
      if (result.ok) setList(result.value)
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
  if (!list) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('challenges.loading')}
      </p>
    )
  }
  if (list.length === 0) {
    return (
      <EmptyState art="flag" text={t('challenges.empty')}>
        <Link className="btn btn-ghost" to={paths.quest}>
          {t('screens.quest.take')}
        </Link>
      </EmptyState>
    )
  }

  const going = (c: Challenge) => c.open && Date.parse(c.endsAt) > now
  const groups = [
    { key: 'invitations', list: list.filter((c) => c.myStatus === 'invited') },
    { key: 'going', list: list.filter((c) => c.myStatus !== 'invited' && going(c)) },
    { key: 'ended', list: list.filter((c) => c.myStatus !== 'invited' && !going(c)) },
  ] as const
  return (
    <>
      {groups
        .filter((group) => group.list.length > 0)
        .map((group) => (
          <section key={group.key} className="challenge-group" aria-labelledby={`ch-${group.key}`}>
            <h2 className="h-m" id={`ch-${group.key}`}>
              {t(`challenges.groups.${group.key}`)}
            </h2>
            {group.list.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                challenge={challenge}
                onChanged={() => void load()}
              />
            ))}
          </section>
        ))}
    </>
  )
}
