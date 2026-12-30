import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { Art } from '../components/art/Art'
import { CardPlaceholders } from '../components/cover/CardPlaceholders'
import { Cover } from '../components/cover/Cover'
import { EmptyState } from '../components/art/EmptyState'
import { SubScreen } from '../components/screen/SubScreen'
import { kmBetween } from '../features/quests/distance'
import { FromYou, FromYouControl } from '../features/quests/FromYou'
import { inLanguage, todayHere } from '../features/quests/questText'
import { usePhonePosition } from '../features/map/usePhonePosition'
import { usePublishedQuests } from '../features/quests/usePublishedQuests'
import { availableToday, type QuestCard } from '../lib/api/quests'
import '../features/quests/Quests.css'

/**
 * Quest › Thematic or Partners (M9 task 4): published quests of that kind, as photo cards. With
 * the rider's position (on a tap, kept on the phone), each card says how far its first checkpoint
 * is, nearest first.
 */
export function QuestListScreen() {
  const { t } = useTranslation()
  const { kind } = useParams()
  if (kind !== 'thematic' && kind !== 'partners') return <Navigate to={paths.quest} replace />
  return (
    <SubScreen
      title={t(kind === 'thematic' ? 'quests.thematicTitle' : 'quests.partnersTitle')}
      eyebrow={t('screens.quest.title')}
      fallback={paths.quest}
    >
      <QuestCards kind={kind === 'thematic' ? 'thematic' : 'partner'} />
    </SubScreen>
  )
}

function QuestCards({ kind }: { kind: 'thematic' | 'partner' }) {
  const { t, i18n } = useTranslation()
  const { value, error } = usePublishedQuests(kind)
  const quests = useMemo(
    () => value?.filter((quest) => availableToday(quest, todayHere())),
    [value],
  )
  const { phone, problem, locate } = usePhonePosition()
  const sorted = useMemo(() => {
    if (!quests || !phone) return quests
    const far = (quest: QuestCard) => (quest.start ? kmBetween(phone, quest.start) : Infinity)
    return [...quests].sort((a, b) => far(a) - far(b))
  }, [quests, phone])

  if (error) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('quests.failed')}
      </p>
    )
  }
  if (!quests) {
    return (
      <>
        <FromYouControl phone={phone} problem={problem} locate={() => void locate()} note="list" />
        <CardPlaceholders text={t('quests.loading')} />
      </>
    )
  }
  if (!sorted || sorted.length === 0)
    return <EmptyState art={kind === 'thematic' ? 'flag' : 'trophy'} text={t('quests.none')} />
  const lang = i18n.language
  // Nothing when its theme isn't for everyone.
  const from = (quest: QuestCard) => quest.partnerName ?? inLanguage(quest.themeName, lang)
  return (
    <>
      <FromYouControl phone={phone} problem={problem} locate={() => void locate()} note="list" />
      <ul className="quest-cards">
        {sorted.map((quest) => (
          <li key={quest.id}>
            <Link to={questPath(quest.id)} className="quest-card">
              <Cover
                path={quest.coverPath}
                size="large"
                className="quest-card__cover"
                none={<Art name={kind === 'thematic' ? 'flag' : 'trophy'} />}
              />
              <span className="quest-card__body">
                {from(quest) ? <span className="eyebrow">{from(quest)}</span> : null}
                <b className="h-m">{inLanguage(quest.title, lang)}</b>
                <span className="quest-card__facts">
                  {quest.routeKm !== null ? (
                    <span className="num">
                      {t('garage.km', { km: quest.routeKm.toLocaleString(lang) })}
                    </span>
                  ) : null}
                  <span>{t('quests.checkpoints', { count: quest.checkpointCount })}</span>
                  {quest.beginnerFriendly ? (
                    <span className="status-pill">{t('quests.beginner')}</span>
                  ) : null}
                  <span className="quest-points num">
                    {t('quests.points', { count: quest.points })}
                  </span>
                </span>
                <FromYou phone={phone} place={quest.start} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
