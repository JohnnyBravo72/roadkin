import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'
import { ServicesSection } from '../features/pitstop/ServicesSection'

/**
 * Pitstop tab (D40; called Apex until M3 task 6): Top lists (a "Soon" card until M12 task 2,
 * part 2), then Services (M12 task 2): readable signed out (D32).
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
      <ServicesSection />
    </TabScreen>
  )
}
