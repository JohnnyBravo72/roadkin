import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { paths } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SubScreen } from '../components/screen/SubScreen'
import { RouteMap } from '../features/map/RouteMap'
import { usePhonePosition } from '../features/map/usePhonePosition'
import { FromYou, FromYouControl } from '../features/quests/FromYou'
import { inLanguage } from '../features/quests/questText'
import { questCoverUrl, questDetail, type QuestDetail } from '../lib/api/quests'
import '../features/quests/Quests.css'

/**
 * A quest's page (M9 task 4; /quests/<id>): its cover and story, the facts, the route with its
 * checkpoints, and each checkpoint's photo rule and hint. Start quest comes with quest runs (M10).
 * An admin opens a draft here too, as its preview (M9 task 3).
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
  const lang = i18n.language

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
      {quest.routeLine && quest.routeLine.length > 1 ? (
        <RouteMap
          line={quest.routeLine}
          pins={quest.checkpoints.map((c) => [c.lng, c.lat])}
          label={t('quests.routeMap')}
        />
      ) : null}
      <section aria-labelledby="quest-checkpoints">
        <h2 className="h-m" id="quest-checkpoints">
          {t('admin.quests.checkpoints')}
        </h2>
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
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
