import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/** Quest tab: taking a quest and challenges, as "Soon" cards until quests ship (M9). */
export function QuestScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.quest.title')} intro={t('screens.quest.intro')}>
      <SoonCard
        icon="flag"
        title={t('screens.quest.take')}
        text={t('screens.quest.takeText')}
        parts={[t('screens.quest.thematic'), t('screens.quest.partners')]}
      />
      <SoonCard
        icon="users"
        title={t('screens.quest.challenges')}
        text={t('screens.quest.challengesText')}
      />
    </TabScreen>
  )
}
