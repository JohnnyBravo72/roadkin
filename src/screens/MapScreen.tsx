import { useTranslation } from 'react-i18next'
import { PlaceholderScreen } from './PlaceholderScreen'

export function MapScreen() {
  const { t } = useTranslation()
  return (
    <PlaceholderScreen
      title={t('screens.map.title')}
      eyebrow={t('screens.map.eyebrow')}
      body={t('screens.map.body')}
    />
  )
}
