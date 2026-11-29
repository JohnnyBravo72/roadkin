import { useTranslation } from 'react-i18next'
import { PlaceholderScreen } from './PlaceholderScreen'

export function WeatherScreen() {
  const { t } = useTranslation()
  return (
    <PlaceholderScreen
      title={t('screens.weather.title')}
      eyebrow={t('screens.weather.eyebrow')}
      body={t('screens.weather.body')}
    />
  )
}
