import { useTranslation } from 'react-i18next'
import { TabScreen } from '../components/screen/TabScreen'
import { ServicesSection } from '../features/pitstop/ServicesSection'
import { TopSection } from '../features/pitstop/TopSection'

/**
 * Pitstop tab (D40; called Apex until M3 task 6): Top (M12 task 2, part 2) and Services (part 1),
 * readable signed out (D32).
 */
export function PitstopScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.pitstop.title')} intro={t('screens.pitstop.intro')}>
      <TopSection />
      <ServicesSection />
    </TabScreen>
  )
}
