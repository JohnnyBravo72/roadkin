import { useTranslation } from 'react-i18next'
import { PlaceholderScreen } from './PlaceholderScreen'

export function RideOutScreen() {
  const { t } = useTranslation()
  return (
    <PlaceholderScreen
      title={t('screens.rideOut.title')}
      eyebrow={t('screens.rideOut.eyebrow')}
      body={t('screens.rideOut.body')}
    />
  )
}
