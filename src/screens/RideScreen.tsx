import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/**
 * Ride tab (the centre button): planning ride-outs (M5), Start ride and riding mode (M6),
 * recording and progress (M8), as "Soon" cards until each ships.
 */
export function RideScreen() {
  const { t } = useTranslation()

  return (
    <TabScreen title={t('screens.ride.title')} intro={t('screens.ride.intro')}>
      <SoonCard
        icon="route"
        title={t('screens.ride.plan')}
        text={t('screens.ride.planText')}
        parts={[t('screens.ride.short'), t('screens.ride.long'), t('screens.ride.random')]}
      />
      <SoonCard
        icon="locate"
        title={t('screens.ride.record')}
        text={t('screens.ride.recordText')}
      />
      <SoonCard
        icon="flag"
        title={t('screens.ride.progress')}
        text={t('screens.ride.progressText')}
      />
    </TabScreen>
  )
}
