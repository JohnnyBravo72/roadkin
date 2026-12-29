import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { paths } from '../app/paths'
import { QuestHub } from '../features/quests/QuestHub'
import { Icon } from '../components/icons/Icon'
import { TabScreen } from '../components/screen/TabScreen'
import '../features/quests/Quests.css'

/**
 * Quest tab (M9 task 4; visual refresh, 28 Dec 2026): the rider's quests under way, the newest one,
 * Take a quest with its two kinds, Challenges (M11 task 2) and Create own quest (R2, D34).
 */
export function QuestScreen() {
  const { t } = useTranslation()
  return (
    <TabScreen title={t('screens.quest.title')} intro={t('screens.quest.intro')}>
      <QuestHub>
        <Link to={paths.questChallenges} className="card quest-challenges-link">
          <Icon name="users" />
          <span>
            <b>{t('screens.quest.challenges')}</b>
            <small>{t('screens.quest.challengesText')}</small>
          </span>
          <Icon name="next" />
        </Link>
        <p className="quest-soon">
          <span>{t('screens.quest.createOwn')}</span>
          <span className="status-pill">{t('screens.quest.comingSoon')}</span>
        </p>
      </QuestHub>
    </TabScreen>
  )
}
