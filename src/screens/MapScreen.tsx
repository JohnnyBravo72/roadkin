import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/** Map tab: road conditions, places and rider reports, as "Soon" cards until they ship (M12). */
export function MapScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.map.title')} intro={t('screens.map.intro')}>
      <SoonCard
        icon="alert"
        title={t('screens.map.conditions')}
        text={t('screens.map.conditionsText')}
      />
      <SoonCard icon="pin" title={t('screens.map.places')} text={t('screens.map.placesText')} />
      <SoonCard icon="plus" title={t('screens.map.report')} text={t('screens.map.reportText')} />
    </TabScreen>
  )
}
