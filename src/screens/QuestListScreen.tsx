import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useParams } from 'react-router'
import { paths, questPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { inLanguage, todayHere } from '../features/quests/questText'
import { availableToday, publishedQuests, questCoverUrl, type QuestCard } from '../lib/api/quests'
import '../features/quests/Quests.css'

/** Quest › Thematic or Partners (M9 task 4): published quests of that kind, as photo cards. */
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
  const [quests, setQuests] = useState<QuestCard[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    void publishedQuests(kind).then((result) => {
      if (!current) return
      setFailed(!result.ok)
      if (result.ok) setQuests(result.value.filter((quest) => availableToday(quest, todayHere())))
    })
    return () => {
      current = false
    }
  }, [kind])

  if (failed) {
    return (
      <p className="form-msg" role="alert">
        <Icon name="alert" />
        {t('quests.failed')}
      </p>
    )
  }
  if (!quests) {
    return (
      <p className="screen-note" aria-busy="true">
        {t('quests.loading')}
      </p>
    )
  }
  if (quests.length === 0) return <p className="screen-text">{t('quests.none')}</p>
  const lang = i18n.language
  return (
    <ul className="quest-cards">
      {quests.map((quest) => (
        <li key={quest.id}>
          <Link to={questPath(quest.id)} className="quest-card">
            {quest.coverPath ? (
              <img className="quest-card__cover" src={questCoverUrl(quest.coverPath)} alt="" />
            ) : null}
            <span className="quest-card__body">
              <span className="eyebrow">
                {quest.partnerName ?? inLanguage(quest.themeName, lang)}
              </span>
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
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
