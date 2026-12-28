import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { questListPath, questPath } from '../../app/paths'
import { RoadArt } from '../../components/art/RoadArt'
import type { IconName } from '../../components/icons/iconNames'
import { myActiveQuests } from '../../lib/api/checkins'
import {
  availableToday,
  publishedQuests,
  questCoverUrl,
  type QuestCard,
} from '../../lib/api/quests'
import { useAuth } from '../auth/authContext'
import { inLanguage, todayHere } from './questText'
import './Quests.css'

interface Hub {
  thematic: QuestCard[]
  partner: QuestCard[]
}

function QuestPicture({ quest, icon }: { quest: QuestCard | undefined; icon: IconName }) {
  return quest?.coverPath ? (
    <img src={questCoverUrl(quest.coverPath)} alt="" />
  ) : (
    <RoadArt icon={icon} />
  )
}

/**
 * The Quest tab's quests (visual refresh, 28 Dec 2026): those the rider has under way with how far
 * they are, the newest one with its cover, then Thematic and Partners as picture cards. When the
 * quests can't be read, the two cards still open their lists, which say so.
 */
export function QuestHub() {
  const { t } = useTranslation()
  const { status } = useAuth()
  const [hub, setHub] = useState<Hub | 'failed' | null>(null)
  const [runs, setRuns] = useState<{ questId: string; done: number }[] | null>(null)

  useEffect(() => {
    let current = true
    void Promise.all([publishedQuests('thematic'), publishedQuests('partner')]).then(
      ([thematic, partner]) => {
        if (!current) return
        if (!thematic.ok || !partner.ok) return setHub('failed')
        const open = (quests: QuestCard[]) =>
          quests.filter((quest) => availableToday(quest, todayHere()))
        setHub({ thematic: open(thematic.value), partner: open(partner.value) })
      },
    )
    return () => {
      current = false
    }
  }, [])

  const signedIn = status === 'signedIn'
  useEffect(() => {
    if (!signedIn) return
    let current = true
    void myActiveQuests().then((result) => {
      if (current) setRuns(result.ok ? result.value : [])
    })
    return () => {
      current = false
    }
  }, [signedIn])

  const waiting = hub === null || status === 'loading' || (signedIn && runs === null)
  const quests = hub && hub !== 'failed' ? hub : { thematic: [], partner: [] }
  const all = [...quests.thematic, ...quests.partner]
  const mine = signedIn ? (runs ?? []) : []
  const underWay = mine.flatMap(({ questId, done }) => {
    const quest = all.find(({ id }) => id === questId)
    return quest ? [{ quest, done }] : []
  })
  // Newest first already; of two kinds, the later one. One under way isn't new to the rider.
  const newest = all
    .filter(({ id }) => !underWay.some(({ quest }) => quest.id === id))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0]

  return (
    <>
      {waiting ? (
        <div className="quest-hero is-loading" aria-busy="true">
          <span className="sr-only">{t('quests.loading')}</span>
        </div>
      ) : (
        <>
          {underWay.length > 0 ? (
            <section className="hub-section" aria-labelledby="quests-under-way">
              <h2 className="h-m" id="quests-under-way">
                {t('quests.hub.underWay')}
              </h2>
              {underWay.map(({ quest, done }) => (
                <UnderWay key={quest.id} quest={quest} done={done} />
              ))}
            </section>
          ) : null}
          {newest ? <NewestQuest quest={newest} /> : null}
        </>
      )}
      <section className="hub-section" aria-labelledby="take-quest">
        <h2 className="h-m" id="take-quest">
          {t('screens.quest.take')}
        </h2>
        <div className="quest-tiles">
          {(['thematic', 'partner'] as const).map((kind) => {
            const list = quests[kind]
            const picture = list.find((quest) => quest.coverPath && quest.id !== newest?.id)
            return (
              <Link
                key={kind}
                to={questListPath(kind === 'thematic' ? 'thematic' : 'partners')}
                className="photo-tile quest-tile"
              >
                <QuestPicture quest={picture} icon={kind === 'thematic' ? 'flag' : 'trophy'} />
                <span className="photo-tile__body">
                  <b>
                    {t(kind === 'thematic' ? 'screens.quest.thematic' : 'screens.quest.partners')}
                  </b>
                  {list.length > 0 ? (
                    <small className="num">
                      {t('pitstop.top.questCount', { count: list.length })}
                    </small>
                  ) : null}
                </span>
              </Link>
            )
          })}
        </div>
      </section>
    </>
  )
}

/** The newest quest, its cover filling the card with the name on it. */
function NewestQuest({ quest }: { quest: QuestCard }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const from = quest.partnerName ?? inLanguage(quest.themeName, language)
  return (
    <Link to={questPath(quest.id)} className="quest-hero">
      <QuestPicture quest={quest} icon="flag" />
      <span className="quest-hero__body">
        <span className="eyebrow">
          {[t('quests.hub.newest'), from].filter(Boolean).join(' · ')}
        </span>
        <b className="h-l">{inLanguage(quest.title, language)}</b>
        <span className="quest-card__facts">
          {quest.routeKm !== null ? (
            <span className="num">
              {t('garage.km', { km: quest.routeKm.toLocaleString(language) })}
            </span>
          ) : null}
          <span>{t('quests.checkpoints', { count: quest.checkpointCount })}</span>
          <span className="quest-points num">{t('quests.points', { count: quest.points })}</span>
        </span>
      </span>
    </Link>
  )
}

/** A quest under way: its picture, its name and how many stops are done. */
function UnderWay({ quest, done }: { quest: QuestCard; done: number }) {
  const { t, i18n } = useTranslation()
  const total = Math.max(1, quest.checkpointCount)
  return (
    <Link to={questPath(quest.id)} className="card quest-way">
      <span className="quest-way__picture">
        <QuestPicture quest={quest} icon="flag" />
      </span>
      <span className="quest-way__body">
        <b>{inLanguage(quest.title, i18n.language)}</b>
        <span className="quest-line__bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, (done / total) * 100)}%` }} />
        </span>
        <small className="num">{t('quests.stop.doneOf', { count: done, total })}</small>
      </span>
    </Link>
  )
}
