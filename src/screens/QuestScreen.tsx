import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { questListPath } from '../app/paths'
import { Icon } from '../components/icons/Icon'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'
import '../features/quests/Quests.css'

/**
 * Quest tab (M9 task 4): Take quest with its two kinds, Create own quest (R2, D34), and Challenges
 * as a "Soon" card until M11.
 */
export function QuestScreen() {
  const { t } = useTranslation()
  return (
    <TabScreen title={t('screens.quest.title')} intro={t('screens.quest.intro')}>
      <section className="card" aria-labelledby="take-quest">
        <h2 className="h-m" id="take-quest">
          {t('screens.quest.take')}
        </h2>
        <div className="quest-tiles">
          <Link to={questListPath('thematic')} className="quest-tile">
            <Icon name="flag" />
            {t('screens.quest.thematic')}
          </Link>
          <Link to={questListPath('partners')} className="quest-tile">
            <Icon name="trophy" />
            {t('screens.quest.partners')}
          </Link>
        </div>
      </section>
      <p className="quest-soon">
        <span>{t('screens.quest.createOwn')}</span>
        <span className="status-pill">{t('screens.quest.comingSoon')}</span>
      </p>
      <SoonCard
        icon="users"
        title={t('screens.quest.challenges')}
        text={t('screens.quest.challengesText')}
      />
    </TabScreen>
  )
}
