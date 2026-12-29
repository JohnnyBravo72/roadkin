import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { questListPath, questPath } from '../../app/paths'
import { Art } from '../../components/art/Art'
import { Cover } from '../../components/cover/Cover'
import type { CoverSize } from '../../lib/kept/covers'
import { peekKept } from '../../lib/kept/kept'
import { useKept } from '../../lib/kept/useKept'
import type { ArtName } from '../../components/art/drawings'
import { myActiveQuests } from '../../lib/api/checkins'
import { availableToday, type QuestCard } from '../../lib/api/quests'
import { useOnline } from '../../pwa/useOnline'
import { useAuth } from '../auth/authContext'
import { isGuest } from '../auth/guest'
import { inLanguage, todayHere } from './questText'
import { usePublishedQuests } from './usePublishedQuests'
import './Quests.css'

const UNDER_WAY = 'quests:under-way'
type ActiveQuests = { questId: string; done: number }[]

/** Undefined while the quests aren't known: then a calm dark box, never a drawing. */
function QuestPicture({
  path,
  art,
  size,
}: {
  path: string | null | undefined
  art: ArtName
  size: CoverSize
}) {
  return <Cover path={path} size={size} none={<Art name={art} />} />
}

/**
 * The Quest tab's quests (visual refresh, 28 Dec 2026): those the rider has under way with how far
 * they are, the newest one with its cover, then Thematic and Partners as picture cards. When the
 * quests can't be read, the two cards still open their lists, which say so. What the phone knows
 * shows at once and is asked again quietly; only the very first time are there placeholders, for
 * the whole tab (`children`, what comes under the quests, too), so nothing real ever moves.
 */
export function QuestHub({ children }: { children?: ReactNode }) {
  const { t } = useTranslation()
  const { status } = useAuth()
  const thematic = usePublishedQuests('thematic')
  const partner = usePublishedQuests('partner')
  const signedIn = status === 'signedIn'
  const online = useOnline()
  const active = useKept(signedIn ? UNDER_WAY : null, 'mine', myActiveQuests)
  // While the session is being read: what this phone's rider had under way (gone at sign-out).
  const under =
    status === 'loading' ? peekKept<ActiveQuests>(UNDER_WAY) : signedIn ? active.value : []

  const failed = thematic.error !== null || partner.error !== null
  const known = thematic.value !== undefined && partner.value !== undefined
  // Without a network there is nothing to wait for: the two kinds still open their lists.
  const waiting =
    online && ((!known && !failed) || (under === undefined && active.error === null && !isGuest()))
  if (waiting) return <HubPlaceholder />

  const open = (quests: QuestCard[] | undefined) =>
    known ? (quests ?? []).filter((quest) => availableToday(quest, todayHere())) : []
  const quests = { thematic: open(thematic.value), partner: open(partner.value) }
  const all = [...quests.thematic, ...quests.partner]
  const underWay = (under ?? []).flatMap(({ questId, done }) => {
    const quest = all.find(({ id }) => id === questId)
    return quest ? [{ quest, done }] : []
  })
  // Newest first already; of two kinds, the later one. One under way isn't new to the rider.
  const newest = all
    .filter(({ id }) => !underWay.some(({ quest }) => quest.id === id))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))[0]

  return (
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
                <QuestPicture
                  path={known ? (picture?.coverPath ?? null) : undefined}
                  size="small"
                  art={kind === 'thematic' ? 'flag' : 'trophy'}
                />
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
      {children}
    </>
  )
}

/** The first time on this phone: the tab's boxes in their sizes, dark and still. */
function HubPlaceholder() {
  const { t } = useTranslation()
  return (
    <div className="hub-wait" aria-busy="true">
      <span className="visually-hidden">{t('quests.loading')}</span>
      <div className="placeholder quest-hero is-loading" />
      <div className="hub-section">
        <h2 className="h-m">{t('screens.quest.take')}</h2>
        <div className="quest-tiles">
          <div className="placeholder quest-tile" />
          <div className="placeholder quest-tile" />
        </div>
      </div>
    </div>
  )
}

/** The newest quest, its cover filling the card with the name on it. */
function NewestQuest({ quest }: { quest: QuestCard }) {
  const { t, i18n } = useTranslation()
  const language = i18n.language
  const from = quest.partnerName ?? inLanguage(quest.themeName, language)
  return (
    <Link to={questPath(quest.id)} className="photo-tile quest-hero">
      <QuestPicture path={quest.coverPath} size="large" art="flag" />
      <span className="photo-tile__body quest-hero__body">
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
        <QuestPicture path={quest.coverPath} size="small" art="flag" />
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
