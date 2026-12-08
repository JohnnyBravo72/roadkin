import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/**
 * Pitstop tab (D40; called Apex until M3 task 6): Top lists and Services, as "Soon" cards until
 * they ship (M12).
 */
export function PitstopScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.pitstop.title')} intro={t('screens.pitstop.intro')}>
      <SoonCard
        icon="trophy"
        title={t('screens.pitstop.top')}
        text={t('screens.pitstop.topText')}
        parts={[
          t('screens.pitstop.routes'),
          t('screens.pitstop.bikers'),
          t('screens.pitstop.quests'),
        ]}
      />
      <SoonCard
        icon="wrench"
        title={t('screens.pitstop.services')}
        text={t('screens.pitstop.servicesText')}
      />
    </TabScreen>
  )
}
