import { useTranslation } from 'react-i18next'
import { SoonCard } from '../components/screen/SoonCard'
import { TabScreen } from '../components/screen/TabScreen'

/**
 * Ride tab (the centre button): planning ride-outs (M5), recording (M7), progress and
 * challenges, laid out as in the sketch until each ships.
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
